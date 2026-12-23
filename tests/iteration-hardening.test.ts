// @spec FR-11
// @spec FR-12
// @spec FR-13
import { isAxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import type { CsrfPluginOptions } from '../src/index';
import { createMockInstance, freshPlugin, getHeader, makeResponseError } from './helpers';

const baseOptions = {
  csrfTokenApi: '/csrf',
  csrfInvalidStatus: 403,
  csrfInvalidMessage: 'CSRF invalid',
  allowRetry: false,
};

describe('TDD 迭代循环 8：URL 归一化、配置校验与头克隆', () => {
  it('token API 带查询参数时仍豁免注入与刷新循环', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('token-1');
    const { instance, requests } = createMockInstance((config) => {
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    createCsrfPlugin({ ...baseOptions, axios: instance });

    await expect(instance.get('/csrf?t=123')).rejects.toMatchObject({ status: 403 });
    expect(requests).toHaveLength(1);
    expect(getHeader(requests[0], 'X-CSRF-Token')).toBeUndefined();
  });

  it('带 baseURL 时 token API 与业务请求正确区分，不触发递归', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      if (getHeader(config, 'X-CSRF-Token') === 'old-token') {
        throw makeResponseError(config, 403, 'CSRF invalid');
      }
      return { ok: true };
    });
    instance.defaults.baseURL = '/api';
    createCsrfPlugin({ ...baseOptions, axios: instance, allowRetry: true });

    const res = await instance.get('/orders');
    expect(res.data).toEqual({ ok: true });
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);
    expect(requests.filter((r) => r.url === '/csrf')[0].baseURL).toBe('/api');
  });

  it('非法配置在入口抛出 TypeError/RangeError', async () => {
    const { createCsrfPlugin } = await freshPlugin();
    const { instance } = createMockInstance(() => ({ ok: true }));
    const bad = (patch: Partial<CsrfPluginOptions>) =>
      expect(() => createCsrfPlugin({ ...baseOptions, axios: instance, ...patch })).toThrow();

    bad({ csrfTokenApi: '' });
    bad({ csrfInvalidMessage: '' });
    bad({ csrfInvalidStatus: NaN });
    // @ts-expect-error 运行时校验非布尔 allowRetry 入参
    bad({ allowRetry: 'yes' });
    bad({ tokenPath: '' });
    bad({ tokenHeader: '' });
    bad({ maxRetries: -1 });
    bad({ maxRetries: 1.5 });
    bad({ maxRetries: Infinity });
    bad({ maxRetries: NaN });
  });

  it('重发克隆 headers，不污染原始错误对象的 config.headers', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    let originalError: unknown;
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      if (getHeader(config, 'X-CSRF-Token') === 'old-token') {
        originalError = makeResponseError(config, 403, 'CSRF invalid');
        throw originalError;
      }
      return { ok: true };
    });
    createCsrfPlugin({ ...baseOptions, axios: instance, allowRetry: true });

    await instance.get('/orders');
    expect(isAxiosError(originalError)).toBe(true);
    if (isAxiosError(originalError) && originalError.config) {
      expect(getHeader(originalError.config, 'X-CSRF-Token')).toBe('old-token');
    }
    expect(getHeader(requests.filter((r) => r.url === '/orders')[1], 'X-CSRF-Token')).toBe('fresh-token');
  });
});
