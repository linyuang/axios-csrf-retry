// @spec FR-05
// @spec FR-06
// @spec FR-08
// @spec FR-10
import { describe, expect, it } from 'vitest';
import { createMockInstance, freshPlugin, makeResponseError } from './helpers';

const baseOptions = {
  csrfTokenApi: '/csrf',
  csrfInvalidStatus: 403,
  csrfInvalidMessage: 'CSRF invalid',
  allowRetry: true,
};

describe('TDD 迭代循环 9：在途卸载与并发失败语义', () => {
  it('eject 后忽略在途刷新结果，不再重发原请求', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    let releaseRefresh!: () => void;
    const gate = new Promise<void>((resolve) => { releaseRefresh = resolve; });

    const { instance, requests } = createMockInstance(async (config) => {
      if (config.url === '/csrf') {
        await gate;
        return { token: 'fresh-token' };
      }
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    const handle = createCsrfPlugin({ ...baseOptions, axios: instance });

    const pending = instance.get('/orders').catch((e: unknown) => e);
    await Promise.resolve();
    handle.eject();
    releaseRefresh();

    const caught = await pending;
    expect(caught).toMatchObject({ status: 403 });
    expect(requests.filter((r) => r.url === '/orders')).toHaveLength(1);
  });

  it('并发刷新失败时共享一次拉取，各自 reject 原始错误，且后续可恢复', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    let csrfCalls = 0;
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') {
        csrfCalls += 1;
        if (csrfCalls === 1) throw makeResponseError(config, 500, 'Token service down');
        return { token: 'recovered-token' };
      }
      if (config.headers?.['X-CSRF-Token'] === 'recovered-token') return { ok: true };
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    createCsrfPlugin({ ...baseOptions, axios: instance });

    const results = await Promise.allSettled([instance.get('/a'), instance.get('/b'), instance.get('/c')]);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected', 'rejected']);
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);

    const res = await instance.get('/d');
    expect(res.data).toEqual({ ok: true });
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(2);
  });

  it('allowRetry=false 且刷新失败时以原始错误 reject，token 不变', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    const { instance } = createMockInstance((config) => {
      if (config.url === '/csrf') throw makeResponseError(config, 500, 'Token service down');
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    const handle = createCsrfPlugin({ ...baseOptions, axios: instance, allowRetry: false });

    const caught = await instance.get('/orders').catch((e: unknown) => e);
    expect(caught).toMatchObject({ status: 403 });
    expect(handle.getToken()).toBe('old-token');
  });

  it('message 匹配但状态码不符时不触发刷新', async () => {
    const { createCsrfPlugin } = await freshPlugin();
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      throw makeResponseError(config, 500, 'CSRF invalid');
    });
    createCsrfPlugin({ ...baseOptions, axios: instance });

    const caught = await instance.get('/orders').catch((e: unknown) => e);
    expect(caught).toMatchObject({ status: 500 });
    expect(requests).toHaveLength(1);
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(0);
  });
});
