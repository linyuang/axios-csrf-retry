// @spec FR-07
import axios, { type InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it } from 'vitest';
import { freshPlugin, getHeader, makeResponseError } from './helpers';

const baseOptions = {
  csrfTokenApi: '/csrf',
  csrfInvalidStatus: 403,
  csrfInvalidMessage: 'CSRF invalid',
  allowRetry: true,
};

function withoutSymbolKeys(config: InternalAxiosRequestConfig): InternalAxiosRequestConfig {
  const copy: InternalAxiosRequestConfig = { ...config };
  for (const key of Object.getOwnPropertySymbols(copy)) {
    Reflect.deleteProperty(copy, key);
  }
  return copy;
}

describe('TDD 迭代循环 7：低版本 axios mergeConfig 兼容', () => {
  it('config 丢失 Symbol 键时仍受 maxRetries 限制，不无限重发', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    const requests: InternalAxiosRequestConfig[] = [];

    // 模拟 axios 1.7.x 的 mergeConfig：仅保留 Object.keys，丢弃 Symbol 键
    const instance = axios.create({
      adapter: async (config) => {
        const stripped = withoutSymbolKeys(config);
        requests.push(stripped);
        if (requests.length > 10) throw new Error('Infinite retry detected');
        if (stripped.url === '/csrf') {
          return {
            data: { token: 'fresh-token' },
            status: 200,
            statusText: 'OK',
            headers: {},
            config: stripped,
          };
        }
        throw makeResponseError(stripped, 403, 'CSRF invalid');
      },
    });

    createCsrfPlugin({ ...baseOptions, axios: instance });

    const caught = await instance.get('/orders').catch((e: unknown) => e);
    expect(caught).toMatchObject({ status: 403 });
    expect(requests.filter((r) => r.url === '/orders')).toHaveLength(2);
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);
    expect(getHeader(requests.filter((r) => r.url === '/orders')[1], 'X-CSRF-Token')).toBe('fresh-token');
  });
});
