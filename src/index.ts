import { AxiosHeaders, type AxiosInstance, type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';

export interface CsrfPluginOptions {
  axios: AxiosInstance;
  csrfTokenApi: string;
  csrfInvalidStatus: number;
  csrfInvalidMessage: string;
  allowRetry: boolean;
  tokenPath?: string;
  tokenHeader?: string;
  maxRetries?: number;
}

export interface CsrfPluginHandle {
  setToken(token: string): void;
  getToken(): string | null;
  eject(): void;
}

// 使用可枚举字符串键：axios 1.x 全系列的 mergeConfig 均保留 Object.keys
const SKIP_KEY = '__csrfSkip';
const RETRY_KEY = '__csrfRetryCount';

type CsrfRequestConfig = InternalAxiosRequestConfig & {
  [SKIP_KEY]?: boolean;
  [RETRY_KEY]?: number;
};

let initialToken: string | null = null;
const activeHandles = new Set<CsrfPluginHandle>();
const installed = new WeakMap<AxiosInstance, CsrfPluginHandle>();

function assertToken(token: unknown): asserts token is string {
  if (typeof token !== 'string' || token.trim() === '') {
    throw new TypeError('CSRF token must be a non-empty string');
  }
}

function setHeaderIfAbsent(
  config: InternalAxiosRequestConfig,
  name: string,
  value: string,
): void {
  const headers = AxiosHeaders.from(config.headers);
  if (headers.has(name)) return;
  headers.set(name, value);
  config.headers = headers;
}

function extractByPath(data: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (current === null || current === undefined) return undefined;
    if (typeof current !== 'object') return undefined;
    return (current as Record<string, unknown>)[key];
  }, data);
}

function isCsrfError(error: unknown, options: CsrfPluginOptions): boolean {
  const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response;
  if (!response || response.status !== options.csrfInvalidStatus) return false;
  const message = (response.data as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message.includes(options.csrfInvalidMessage);
}

export function getToken(): string | null {
  return initialToken;
}

export function setCsrfToken(token: string): void {
  assertToken(token);
  initialToken = token;
  for (const handle of activeHandles) {
    handle.setToken(token);
  }
}

export function createCsrfPlugin(options: CsrfPluginOptions): CsrfPluginHandle {
  installed.get(options.axios)?.eject();
  let token: string | null = initialToken;
  let refreshPromise: Promise<string> | null = null;
  const tokenHeader = options.tokenHeader ?? 'X-CSRF-Token';
  const tokenPath = options.tokenPath ?? 'token';

  function refreshToken(): Promise<string> {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      const config = { [SKIP_KEY]: true } as AxiosRequestConfig & { [SKIP_KEY]?: boolean };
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

  const requestId = options.axios.interceptors.request.use((config) => {
    const current = config as CsrfRequestConfig;
    if (current[SKIP_KEY] === true || current.url === options.csrfTokenApi) return current;
    if (token !== null) setHeaderIfAbsent(current, tokenHeader, token);
    return current;
  });

  const responseId = options.axios.interceptors.response.use(undefined, async (error) => {
    const config = (error as { config?: CsrfRequestConfig } | null)?.config;
    if (!config || config[SKIP_KEY] === true || config.url === options.csrfTokenApi) {
      return Promise.reject(error);
    }
    if (!isCsrfError(error, options)) return Promise.reject(error);
    const retries = config[RETRY_KEY] ?? 0;
    if (retries < (options.maxRetries ?? 1)) {
      try {
        await refreshToken();
      } catch {
        return Promise.reject(error);
      }
      if (options.allowRetry) {
        const retryConfig = { ...config, [RETRY_KEY]: retries + 1 } as CsrfRequestConfig;
        const headers = AxiosHeaders.from(retryConfig.headers);
        headers.set(tokenHeader, token as string);
        retryConfig.headers = headers;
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
    eject(): void {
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
