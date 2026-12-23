/**
 * axios-csrf-retry —— 基于 axios 拦截器的 CSRF token 自动刷新与失败请求重发插件。
 *
 * 工作流程：
 *   1. 请求拦截器：持有 token 时为业务请求注入 token 请求头；token 接口自身豁免。
 *   2. 响应错误拦截器：仅当「状态码 + 响应 message」同时匹配 CSRF 失效条件时，
 *      以 single-flight 方式 GET csrfTokenApi 刷新 token。
 *   3. 根据 allowRetry 决定是否携带新 token 重发原请求；重发次数受 maxRetries 限制。
 *
 * 设计约束：
 *   - 非 CSRF 错误、刷新失败、超出重试上限，一律原样透传原始错误，不包装掩盖业务错误。
 *   - 全文件禁止 as / <T> 类型断言，统一使用类型守卫与 in 窄化（见 AGENTS.md §2.1）。
 *
 * SDD 溯源：本文件中的专门写法均标注 @spec / @decision / @guard，
 * 修改前必须按 AGENTS.md §2.5 查阅 docs/SPEC.md 与 docs/ADR/，防止无据改动。
 */
import {
  AxiosHeaders,
  isAxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';

/** 创建插件所需的配置。除 tokenPath / tokenHeader / maxRetries 外均为必填且入口校验。 */
export interface CsrfPluginOptions {
  /** 目标 axios 实例（也支持直接传入 axios 本身） */
  axios: AxiosInstance;
  /** 获取 CSRF token 的 GET 接口地址 */
  csrfTokenApi: string;
  /** 服务端判定 CSRF 校验失败时返回的状态码 */
  csrfInvalidStatus: number;
  /** 失败响应 data.message 需包含的子串，与状态码共同构成失效判定 */
  csrfInvalidMessage: string;
  /** 是否在刷新 token 后重发当前失败请求；为 false 时仍刷新 token 供后续请求使用 */
  allowRetry: boolean;
  /** 从 csrfTokenApi 响应体 data 中提取 token 的点路径，如 'token'、'a.b.x'、'a.0.x'；默认 'token' */
  tokenPath?: string;
  /** 注入到业务请求上的 token 请求头名；默认 'X-CSRF-Token' */
  tokenHeader?: string;
  /** 单个请求允许重发的最大次数，默认 1；达到上限后不再刷新也不再重发 */
  maxRetries?: number;
}

/** 插件实例句柄，用于实例级 token 管理、读取与卸载拦截器。 */
export interface CsrfPluginHandle {
  /** 设置当前插件实例的 token（入参必须是非空字符串） */
  setToken(token: string): void;
  /** 读取当前插件实例的 token；未设置时为 null */
  getToken(): string | null;
  /** 卸载请求/响应拦截器，并忽略在途刷新结果（不再重发） */
  eject(): void;
}

/**
 * 请求级元数据键：使用可枚举字符串键而非 Symbol。
 * 原因：axios 1.7.x 的 mergeConfig 仅遍历 Object.keys，会丢弃 Symbol 键，
 * 导致重试计数在重发时归零并陷入无限刷新重发；字符串键可兼容 axios 1.x 全系列。
 * @spec FR-07
 * @decision DEC-01
 * @guard tests/compatibility.test.ts
 */
const SKIP_KEY = '__csrfSkip';
const RETRY_KEY = '__csrfRetryCount';

/** 全局 token：供应用启动阶段通过 setCsrfToken 预设，并在插件创建时作为初始 token */
let globalToken: string | null = null;
/** 所有活跃插件实例，setCsrfToken 会同步更新它们 */
const activeHandles = new Set<CsrfPluginHandle>();
/** 记录每个 axios 实例上已安装的插件，保证重复安装时先卸载旧拦截器（幂等） */
const installed = new WeakMap<AxiosInstance, CsrfPluginHandle>();

/** 判断未知值是否为非 null 对象，供后续安全读取任意字段 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** 校验非空字符串并窄化为 string；同时用于 token 与配置项校验 */
function assertNonEmptyString(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${field} must be a non-empty string`);
  }
}

function assertToken(token: unknown): asserts token is string {
  assertNonEmptyString(token, 'CSRF token');
}

/**
 * 入口配置校验：尽早暴露非法配置，避免运行期出现 NaN/Infinity 导致的异常重试行为。
 * 特别注意 maxRetries 必须是非负安全整数，否则会失去防死循环保护。
 * @spec FR-13
 * @decision DEC-02
 * @guard tests/iteration-hardening.test.ts
 * @guard tests/iteration-final.test.ts
 */
function validateOptions(options: CsrfPluginOptions): void {
  if (typeof options?.axios?.interceptors?.request?.use !== 'function' ||
      typeof options.axios.interceptors.response?.use !== 'function') {
    throw new TypeError('axios must be an AxiosInstance');
  }
  assertNonEmptyString(options.csrfTokenApi, 'csrfTokenApi');
  assertNonEmptyString(options.csrfInvalidMessage, 'csrfInvalidMessage');
  if (typeof options.csrfInvalidStatus !== 'number' || !Number.isFinite(options.csrfInvalidStatus)) {
    throw new TypeError('csrfInvalidStatus must be a finite number');
  }
  if (typeof options.allowRetry !== 'boolean') {
    throw new TypeError('allowRetry must be a boolean');
  }
  if (options.tokenPath !== undefined) assertNonEmptyString(options.tokenPath, 'tokenPath');
  if (options.tokenHeader !== undefined) assertNonEmptyString(options.tokenHeader, 'tokenHeader');
  if (options.maxRetries !== undefined &&
      (!Number.isSafeInteger(options.maxRetries) || options.maxRetries < 0)) {
    throw new RangeError('maxRetries must be a non-negative safe integer');
  }
}

/**
 * 统一处理 token 请求头，始终克隆 headers 生成新配置对象。
 * 克隆是为了不原地修改 error.config.headers，避免污染调用方持有的原始错误对象；
 * overwrite=false 时不覆盖调用方显式设置的同名头，重发时 overwrite=true 用新 token 替换旧 token。
 * @spec FR-01
 * @spec FR-11
 * @decision DEC-04
 * @guard tests/iteration-hardening.test.ts
 * @guard tests/request-interceptor.test.ts
 */
function applyHeader(
  config: InternalAxiosRequestConfig,
  name: string,
  value: string,
  overwrite: boolean,
): InternalAxiosRequestConfig {
  const headers = new AxiosHeaders(config.headers);
  if (!overwrite && headers.has(name)) return config;
  headers.set(name, value);
  return { ...config, headers };
}

/** 归一化 URL：拼接 baseURL、去掉 query/hash 与末尾斜杠，用于豁免判断 */
function normalizeUrl(url: string | undefined, baseURL: string | undefined): string {
  const raw = url ?? '';
  const absolute = /^[a-z][a-z\d+\-.]*:\/\//i.test(raw) || raw.startsWith('//');
  const combined = absolute || !baseURL
    ? raw
    : `${baseURL.replace(/\/+$/, '')}/${raw.replace(/^\/+/, '')}`;
  return combined.split(/[?#]/)[0].replace(/\/+$/, '');
}

/** 判断请求是否由插件内部发起（拉取 token 的请求带 SKIP_KEY 标记） */
function isSkipRequest(config: InternalAxiosRequestConfig | AxiosRequestConfig): boolean {
  return SKIP_KEY in config && config[SKIP_KEY] === true;
}

/** 读取重试计数；对异常或非法的元数据值按 0 处理，保持防御性 */
function getRetryCount(config: InternalAxiosRequestConfig): number {
  if (RETRY_KEY in config) {
    const value = config[RETRY_KEY];
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value;
  }
  return 0;
}

/**
 * 判断是否为 token 接口自身请求：必须豁免 token 注入与失效重试，否则会递归死循环。
 * 归一化比较可覆盖带查询参数、绝对 URL 与 baseURL 组合等常见用法。
 * @spec FR-02
 * @spec FR-12
 * @guard tests/iteration-hardening.test.ts
 * @guard tests/request-interceptor.test.ts
 */
function isTokenApiRequest(
  config: InternalAxiosRequestConfig | AxiosRequestConfig,
  options: CsrfPluginOptions,
): boolean {
  if (isSkipRequest(config)) return true;
  const target = normalizeUrl(options.csrfTokenApi, options.axios.defaults.baseURL);
  const current = normalizeUrl(config.url, config.baseURL);
  return target !== '' && current === target;
}

/**
 * 按点路径逐层读取响应数据；数字段同时适配数组下标与对象键，非对象层直接返回 undefined。
 * @spec FR-04
 * @guard tests/token-fetch.test.ts
 */
function extractByPath(data: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (!isRecord(current)) return undefined;
    return current[key];
  }, data);
}

/**
 * CSRF 失效判定：必须是 AxiosError，且状态码与 data.message 同时满足条件。
 * 双条件可避免仅凭 403 就误触发 token 刷新（403 也可能源于权限不足）。
 * @spec FR-05
 * @decision DEC-06
 * @guard tests/token-fetch.test.ts
 * @guard tests/iteration-lifecycle.test.ts
 */
function isCsrfError(error: unknown, options: CsrfPluginOptions): boolean {
  if (!isAxiosError<unknown>(error)) return false;
  const response = error.response;
  if (!response || response.status !== options.csrfInvalidStatus) return false;
  if (!isRecord(response.data)) return false;
  const message = response.data.message;
  return typeof message === 'string' && message.includes(options.csrfInvalidMessage);
}

/**
 * 读取应用启动阶段设置的全局 token（刷新后的实例 token 请通过 handle.getToken 读取）。
 * @spec FR-14
 * @guard tests/token-store.test.ts
 */
export function getToken(): string | null {
  return globalToken;
}

/**
 * 应用启动阶段直接设置 token，跳过首次 token 探测请求；
 * 会同步到所有已创建的活跃插件实例，因此创建插件前后调用均可。
 * @spec FR-14
 * @guard tests/token-store.test.ts
 */
export function setCsrfToken(token: string): void {
  assertToken(token);
  globalToken = token;
  for (const handle of activeHandles) {
    handle.setToken(token);
  }
}

/**
 * 在 axios 实例上安装 CSRF 拦截器，返回可管理该实例的句柄。
 * 对同一 axios 实例重复调用会先卸载旧实例，避免重复注册导致重复刷新。
 * @spec FR-10
 */
export function createCsrfPlugin(options: CsrfPluginOptions): CsrfPluginHandle {
  validateOptions(options);
  installed.get(options.axios)?.eject();

  let token: string | null = globalToken;
  /** eject 后置为 true，用于忽略在途刷新完成后的重发动作（@decision DEC-05） */
  let disposed = false;
  /** single-flight 缓存：并发失效请求共享同一次 token 拉取（@spec FR-06） */
  let refreshPromise: Promise<string> | null = null;
  const tokenHeader = options.tokenHeader ?? 'X-CSRF-Token';
  const tokenPath = options.tokenPath ?? 'token';

  /**
   * 拉取并保存新 token；无论成功或失败都在 finally 清空缓存，保证后续请求可再次刷新。
   * @spec FR-06
   * @guard tests/token-fetch.test.ts
   * @guard tests/iteration-lifecycle.test.ts
   */
  function refreshToken(): Promise<string> {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      const config: AxiosRequestConfig & Record<typeof SKIP_KEY, boolean> = { [SKIP_KEY]: true };
      const response = await options.axios.get(options.csrfTokenApi, config);
      const value = extractByPath(response.data, tokenPath);
      assertToken(value);
      token = value;
      return value;
    })().finally(() => {
      refreshPromise = null;
    });
    return refreshPromise;
  }

  /**
   * 请求拦截器：无 token 时不阻塞业务请求，待响应判定 CSRF 失效后再按需获取。
   * @spec FR-01
   * @spec FR-02
   * @spec FR-03
   * @decision DEC-09
   * @guard tests/request-interceptor.test.ts
   * @guard tests/token-fetch.test.ts
   */
  const requestId = options.axios.interceptors.request.use((config) => {
    if (isTokenApiRequest(config, options)) return config;
    if (token !== null) return applyHeader(config, tokenHeader, token, false);
    return config;
  });

  /**
   * 响应错误拦截器：只处理 CSRF 失效，其它错误原样 reject。
   * @spec FR-05
   * @spec FR-07
   * @spec FR-08
   * @spec FR-09
   * @spec FR-10
   * @decision DEC-03
   * @decision DEC-05
   * @decision DEC-07
   * @decision DEC-08
   * @guard tests/retry.test.ts
   * @guard tests/retry-guard.test.ts
   * @guard tests/lifecycle.test.ts
   * @guard tests/iteration-lifecycle.test.ts
   * @guard tests/iteration-final.test.ts
   */
  const responseId = options.axios.interceptors.response.use(undefined, async (error: unknown) => {
    if (!isAxiosError<unknown>(error)) return Promise.reject(error);
    const config = error.config;
    if (!config || isTokenApiRequest(config, options)) return Promise.reject(error);
    if (!isCsrfError(error, options)) return Promise.reject(error);

    // 校验重试次数必须在刷新之前：达到上限时连 token 也不再刷新，杜绝无限循环（@decision DEC-07）
    const retries = getRetryCount(config);
    const canRetry = options.allowRetry && retries < (options.maxRetries ?? 1);
    // allowRetry=false 时依然刷新 token 供后续请求使用，但当前请求不重发（@decision DEC-03）
    if (!options.allowRetry || canRetry) {
      try {
        await refreshToken();
      } catch {
        // 刷新失败时以原始业务错误 reject，避免掩盖真正的失败原因（@decision DEC-08）
        return Promise.reject(error);
      }
      if (disposed || token === null) return Promise.reject(error);
      if (canRetry) {
        // 克隆 headers 并覆盖旧 token，同时递增重试计数后经 axios.request 重走拦截器（@spec FR-11）
        const retryConfig: InternalAxiosRequestConfig & Record<typeof RETRY_KEY, number> = {
          ...applyHeader(config, tokenHeader, token, true),
          [RETRY_KEY]: retries + 1,
        };
        return options.axios.request(retryConfig);
      }
    }
    return Promise.reject(error);
  });

  const handle: CsrfPluginHandle = {
    setToken(value: string): void {
      assertToken(value);
      token = value;
    },
    getToken(): string | null {
      return token;
    },
    /** 卸载拦截器并忽略在途刷新结果（@spec FR-10 / @decision DEC-05） */
    eject(): void {
      disposed = true;
      options.axios.interceptors.request.eject(requestId);
      options.axios.interceptors.response.eject(responseId);
      if (installed.get(options.axios) === handle) installed.delete(options.axios);
      activeHandles.delete(handle);
    },
  };

  activeHandles.add(handle);
  installed.set(options.axios, handle);
  return handle;
}

export default createCsrfPlugin;
