// @spec FR-07
import { describe, expect, it } from 'vitest';
import { createMockInstance, freshPlugin, getHeader, makeResponseError } from './helpers';

const baseOptions = {
  csrfTokenApi: '/csrf',
  csrfInvalidStatus: 403,
  csrfInvalidMessage: 'CSRF invalid',
  allowRetry: true,
};

describe('TDD 循环 4：CSRF 失效后重发原请求', () => {
  it('刷新 token 后重发原请求并返回最终成功结果', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      if (getHeader(config, 'X-CSRF-Token') === 'old-token') {
        throw makeResponseError(config, 403, 'CSRF invalid');
      }
      return { ok: true, id: 42 };
    });
    createCsrfPlugin({ ...baseOptions, axios: instance });

    const res = await instance.get('/orders');
    expect(res.data).toEqual({ ok: true, id: 42 });
    expect(requests.filter((r) => r.url === '/orders')).toHaveLength(2);
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);
    expect(getHeader(requests.filter((r) => r.url === '/orders')[1], 'X-CSRF-Token')).toBe('fresh-token');
  });

  it('重发请求保留原 method、params、data 与业务头', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      if (getHeader(config, 'X-CSRF-Token') === 'old-token') {
        throw makeResponseError(config, 403, 'CSRF invalid');
      }
      return { saved: true };
    });
    createCsrfPlugin({ ...baseOptions, axios: instance });

    await instance.post('/orders', { amount: 100 }, {
      params: { tenant: 'a' },
      headers: { 'X-Trace-Id': 'trace-1' },
    });
    const orderRequests = requests.filter((r) => r.url === '/orders');
    expect(orderRequests[1].method).toBe('post');
    expect(orderRequests[1].params).toEqual({ tenant: 'a' });
    expect(orderRequests[1].data).toBe('{"amount":100}');
    expect(getHeader(orderRequests[1], 'X-Trace-Id')).toBe('trace-1');
    expect(getHeader(orderRequests[1], 'X-CSRF-Token')).toBe('fresh-token');
  });

  it('非 CSRF 错误不刷新 token 也不重发，原错误对象原样 reject', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('token-1');
    const { instance, requests } = createMockInstance((config) => {
      throw makeResponseError(config, 500, 'Internal error');
    });
    createCsrfPlugin({ ...baseOptions, axios: instance });

    const err = instance.get('/orders').catch((e: unknown) => e);
    const caught = await err;
    expect(caught).toMatchObject({ status: 500 });
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe('/orders');
  });
});
