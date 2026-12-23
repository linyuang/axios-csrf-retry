// @spec FR-09
// @spec FR-10
// @spec FR-14
import { describe, expect, it } from 'vitest';
import { createMockInstance, freshPlugin, getHeader, makeResponseError } from './helpers';

const baseOptions = {
  csrfTokenApi: '/csrf',
  csrfInvalidStatus: 403,
  csrfInvalidMessage: 'CSRF invalid',
  allowRetry: true,
};

describe('TDD 循环 6：错误语义、卸载与幂等', () => {
  it('刷新失败时以原始错误 reject，且后续请求可再次尝试刷新', async () => {
    const { createCsrfPlugin } = await freshPlugin();
    let csrfCalls = 0;
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') {
        csrfCalls += 1;
        if (csrfCalls === 1) throw makeResponseError(config, 500, 'Token service down');
        return { token: 'recovered-token' };
      }
      if (getHeader(config, 'X-CSRF-Token') === 'recovered-token') return { ok: true };
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    createCsrfPlugin({ ...baseOptions, axios: instance });

    const firstError = await instance.get('/orders').catch((e: unknown) => e);
    expect(firstError).toMatchObject({ status: 403 });
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);

    const res = await instance.get('/orders');
    expect(res.data).toEqual({ ok: true });
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(2);
  });

  it('网络层错误（无 response）原样 reject，不触发刷新', async () => {
    const { createCsrfPlugin } = await freshPlugin();
    const networkError = new Error('Network Error');
    const { instance, requests } = createMockInstance(() => {
      throw networkError;
    });
    createCsrfPlugin({ ...baseOptions, axios: instance });

    const caught = await instance.get('/orders').catch((e: unknown) => e);
    expect(caught).toBe(networkError);
    expect(requests).toHaveLength(1);
  });

  it('eject 后不再注入 token 头，也不再触发刷新与重发', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('token-1');
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    const handle = createCsrfPlugin({ ...baseOptions, axios: instance });
    handle.eject();

    await expect(instance.get('/orders')).rejects.toMatchObject({ status: 403 });
    expect(getHeader(requests[0], 'X-CSRF-Token')).toBeUndefined();
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(0);
  });

  it('对同一 axios 实例重复安装时先卸载旧拦截器（幂等）', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      if (getHeader(config, 'X-CSRF-Token') === 'old-token') {
        throw makeResponseError(config, 403, 'CSRF invalid');
      }
      return { ok: true };
    });
    createCsrfPlugin({ ...baseOptions, axios: instance });
    createCsrfPlugin({ ...baseOptions, axios: instance });

    expect(instance.interceptors.request.handlers).toHaveLength(1);
    expect(instance.interceptors.response.handlers).toHaveLength(1);

    const res = await instance.get('/orders');
    expect(res.data).toEqual({ ok: true });
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);
    expect(requests.filter((r) => r.url === '/orders')).toHaveLength(2);
  });

  it('插件创建后调用 setCsrfToken 会同步更新已创建实例的 token', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    const { instance, requests } = createMockInstance(() => ({ ok: true }));
    const handle = createCsrfPlugin({ ...baseOptions, axios: instance });

    setCsrfToken('started-token');
    expect(handle.getToken()).toBe('started-token');
    await instance.get('/orders');
    expect(getHeader(requests[0], 'X-CSRF-Token')).toBe('started-token');
  });
});
