import type { AxiosInstance } from 'axios';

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

let initialToken: string | null = null;
const activeHandles = new Set<CsrfPluginHandle>();

function assertToken(token: unknown): asserts token is string {
  if (typeof token !== 'string' || token.trim() === '') {
    throw new TypeError('CSRF token must be a non-empty string');
  }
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

export function createCsrfPlugin(_options: CsrfPluginOptions): CsrfPluginHandle {
  let token: string | null = initialToken;

  const handle: CsrfPluginHandle = {
    setToken(value: string): void {
      assertToken(value);
      token = value;
    },
    getToken(): string | null {
      return token;
    },
    eject(): void {
      activeHandles.delete(handle);
    },
  };

  activeHandles.add(handle);
  return handle;
}

export default createCsrfPlugin;
