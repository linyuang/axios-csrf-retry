import { AxiosHeaders, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';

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

const SKIP = Symbol('csrfSkip');
const RETRY_COUNT = Symbol('csrfRetryCount');

type CsrfRequestConfig = InternalAxiosRequestConfig & {
  [SKIP]?: boolean;
  [RETRY_COUNT]?: number;
};

let initialToken: string | null = null;
const activeHandles = new Set<CsrfPluginHandle>();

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
  let token: string | null = initialToken;
  const tokenHeader = options.tokenHeader ?? 'X-CSRF-Token';

  const requestId = options.axios.interceptors.request.use((config) => {
    const current = config as CsrfRequestConfig;
    if (current[SKIP] === true || current.url === options.csrfTokenApi) return current;
    if (token !== null) setHeaderIfAbsent(current, tokenHeader, token);
    return current;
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
      activeHandles.delete(handle);
    },
  };

  activeHandles.add(handle);
  return handle;
}

export default createCsrfPlugin;
