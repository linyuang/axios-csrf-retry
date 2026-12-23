import {
  AxiosHeaders,
  isAxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';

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

let globalToken: string | null = null;
const activeHandles = new Set<CsrfPluginHandle>();
const installed = new WeakMap<AxiosInstance, CsrfPluginHandle>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function assertNonEmptyString(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`${field} must be a non-empty string`);
  }
}

function assertToken(token: unknown): asserts token is string {
  assertNonEmptyString(token, 'CSRF token');
}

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

function normalizeUrl(url: string | undefined, baseURL: string | undefined): string {
  const raw = url ?? '';
  const absolute = /^[a-z][a-z\d+\-.]*:\/\//i.test(raw) || raw.startsWith('//');
  const combined = absolute || !baseURL
    ? raw
    : `${baseURL.replace(/\/+$/, '')}/${raw.replace(/^\/+/, '')}`;
  return combined.split(/[?#]/)[0].replace(/\/+$/, '');
}

function isSkipRequest(config: InternalAxiosRequestConfig | AxiosRequestConfig): boolean {
  return SKIP_KEY in config && config[SKIP_KEY] === true;
}

function getRetryCount(config: InternalAxiosRequestConfig): number {
  if (RETRY_KEY in config) {
    const value = config[RETRY_KEY];
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value;
  }
  return 0;
}

function isTokenApiRequest(
  config: InternalAxiosRequestConfig | AxiosRequestConfig,
  options: CsrfPluginOptions,
): boolean {
  if (isSkipRequest(config)) return true;
  const target = normalizeUrl(options.csrfTokenApi, options.axios.defaults.baseURL);
  const current = normalizeUrl(config.url, config.baseURL);
  return target !== '' && current === target;
}

function extractByPath(data: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (!isRecord(current)) return undefined;
    return current[key];
  }, data);
}

function isCsrfError(error: unknown, options: CsrfPluginOptions): boolean {
  if (!isAxiosError<unknown>(error)) return false;
  const response = error.response;
  if (!response || response.status !== options.csrfInvalidStatus) return false;
  if (!isRecord(response.data)) return false;
  const message = response.data.message;
  return typeof message === 'string' && message.includes(options.csrfInvalidMessage);
}

export function getToken(): string | null {
  return globalToken;
}

export function setCsrfToken(token: string): void {
  assertToken(token);
  globalToken = token;
  for (const handle of activeHandles) {
    handle.setToken(token);
  }
}

export function createCsrfPlugin(options: CsrfPluginOptions): CsrfPluginHandle {
  validateOptions(options);
  installed.get(options.axios)?.eject();
  let token: string | null = globalToken;
  let disposed = false;
  let refreshPromise: Promise<string> | null = null;
  const tokenHeader = options.tokenHeader ?? 'X-CSRF-Token';
  const tokenPath = options.tokenPath ?? 'token';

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

  const requestId = options.axios.interceptors.request.use((config) => {
    if (isTokenApiRequest(config, options)) return config;
    if (token !== null) return applyHeader(config, tokenHeader, token, false);
    return config;
  });

  const responseId = options.axios.interceptors.response.use(undefined, async (error: unknown) => {
    if (!isAxiosError<unknown>(error)) return Promise.reject(error);
    const config = error.config;
    if (!config || isTokenApiRequest(config, options)) return Promise.reject(error);
    if (!isCsrfError(error, options)) return Promise.reject(error);

    const retries = getRetryCount(config);
    const canRetry = options.allowRetry && retries < (options.maxRetries ?? 1);
    if (!options.allowRetry || canRetry) {
      try {
        await refreshToken();
      } catch {
        return Promise.reject(error);
      }
      if (disposed || token === null) return Promise.reject(error);
      if (canRetry) {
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
