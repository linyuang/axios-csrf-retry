// @spec FR-08
// @spec FR-09
// @spec FR-13
import { describe, expect, it } from 'vitest';
import { createMockInstance, freshPlugin, makeResponseError } from './helpers';

const baseOptions = {
  csrfTokenApi: '/csrf',
  csrfInvalidStatus: 403,
  csrfInvalidMessage: 'CSRF invalid',
  allowRetry: false,
};

describe('TDD 迭代循环 10：终审 Minor 修复', () => {
  it('allowRetry=false 且 maxRetries=0 时仍刷新 token 供后续请求使用', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    const handle = createCsrfPlugin({ ...baseOptions, axios: instance, maxRetries: 0 });

    await expect(instance.get('/orders')).rejects.toMatchObject({ status: 403 });
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);
    expect(handle.getToken()).toBe('fresh-token');
  });

  it('axios 非法时抛出 TypeError', async () => {
    const { createCsrfPlugin } = await freshPlugin();
    const invalidAxios = {};
    // @ts-expect-error 运行时校验非 axios 实例入参
    expect(() => createCsrfPlugin({ ...baseOptions, axios: invalidAxios })).toThrow(TypeError);
  });

  it('并发刷新失败时每个请求 reject 各自的原始错误对象', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    const originalErrors = new Map<string, unknown>();
    const { instance } = createMockInstance((config) => {
      if (config.url === '/csrf') throw makeResponseError(config, 500, 'Token service down');
      const error = makeResponseError(config, 403, 'CSRF invalid');
      originalErrors.set(config.url ?? '', error);
      throw error;
    });
    createCsrfPlugin({ ...baseOptions, axios: instance, allowRetry: true });

    const results = await Promise.allSettled([instance.get('/a'), instance.get('/b'), instance.get('/c')]);
    results.forEach((result, index) => {
      const url = ['/a', '/b', '/c'][index] ?? '';
      expect(result.status).toBe('rejected');
      if (result.status === 'rejected') expect(result.reason).toBe(originalErrors.get(url));
    });
  });
});
