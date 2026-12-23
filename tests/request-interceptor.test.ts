// @spec FR-01
// @spec FR-02
// @spec FR-03
import { describe, expect, it } from 'vitest';
import { createMockInstance, freshPlugin, getHeader } from './helpers';

describe('TDD 循环 2：请求拦截器注入与豁免', () => {
  it('持有 token 时业务请求注入 X-CSRF-Token', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('token-1');
    const { instance, requests } = createMockInstance(() => ({ ok: true }));
    createCsrfPlugin({
      axios: instance,
      csrfTokenApi: '/csrf',
      csrfInvalidStatus: 403,
      csrfInvalidMessage: 'CSRF invalid',
      allowRetry: false,
    });

    await instance.get('/orders');
    expect(getHeader(requests[0], 'X-CSRF-Token')).toBe('token-1');
  });

  it('csrfTokenApi 自身请求跳过注入', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('token-1');
    const { instance, requests } = createMockInstance(() => ({ token: 'token-2' }));
    createCsrfPlugin({
      axios: instance,
      csrfTokenApi: '/csrf',
      csrfInvalidStatus: 403,
      csrfInvalidMessage: 'CSRF invalid',
      allowRetry: false,
    });

    await instance.get('/csrf');
    expect(getHeader(requests[0], 'X-CSRF-Token')).toBeUndefined();
  });

  it('调用方已显式设置 token 头时不覆盖', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('token-1');
    const { instance, requests } = createMockInstance(() => ({ ok: true }));
    createCsrfPlugin({
      axios: instance,
      csrfTokenApi: '/csrf',
      csrfInvalidStatus: 403,
      csrfInvalidMessage: 'CSRF invalid',
      allowRetry: false,
    });

    await instance.get('/orders', { headers: { 'X-CSRF-Token': 'caller-token' } });
    expect(getHeader(requests[0], 'X-CSRF-Token')).toBe('caller-token');
  });

  it('自定义 tokenHeader 生效', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('token-1');
    const { instance, requests } = createMockInstance(() => ({ ok: true }));
    createCsrfPlugin({
      axios: instance,
      csrfTokenApi: '/csrf',
      csrfInvalidStatus: 403,
      csrfInvalidMessage: 'CSRF invalid',
      allowRetry: false,
      tokenHeader: 'X-XSRF-TOKEN',
    });

    await instance.get('/orders');
    expect(getHeader(requests[0], 'X-XSRF-TOKEN')).toBe('token-1');
    expect(getHeader(requests[0], 'X-CSRF-Token')).toBeUndefined();
  });

  it('无 token 时不注入该头，业务请求正常发出', async () => {
    const { createCsrfPlugin } = await freshPlugin();
    const { instance, requests } = createMockInstance(() => ({ ok: true }));
    createCsrfPlugin({
      axios: instance,
      csrfTokenApi: '/csrf',
      csrfInvalidStatus: 403,
      csrfInvalidMessage: 'CSRF invalid',
      allowRetry: false,
    });

    const res = await instance.get('/orders');
    expect(res.data).toEqual({ ok: true });
    expect(requests).toHaveLength(1);
    expect(getHeader(requests[0], 'X-CSRF-Token')).toBeUndefined();
  });
});
