// @spec FR-07
// @spec FR-08
import { describe, expect, it } from 'vitest';
import { createMockInstance, freshPlugin, makeResponseError } from './helpers';

const baseOptions = {
  csrfTokenApi: '/csrf',
  csrfInvalidStatus: 403,
  csrfInvalidMessage: 'CSRF invalid',
};

describe('TDD 循环 5：allowRetry 与防死循环', () => {
  it('allowRetry=false 时刷新 token 但不重发原请求，原错误对象原样 reject', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    let originalError: unknown;
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      originalError = makeResponseError(config, 403, 'CSRF invalid');
      throw originalError;
    });
    const handle = createCsrfPlugin({ ...baseOptions, axios: instance, allowRetry: false });

    const caught = await instance.get('/orders').catch((e: unknown) => e);
    expect(caught).toBe(originalError);
    expect(requests.filter((r) => r.url === '/orders')).toHaveLength(1);
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);
    expect(handle.getToken()).toBe('fresh-token');
  });

  it('重发后仍失效时达到 maxRetries 上限即停止，不再刷新或第三次重发', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: `fresh-${requests.length}` };
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    createCsrfPlugin({ ...baseOptions, axios: instance, allowRetry: true });

    await expect(instance.get('/orders')).rejects.toMatchObject({ status: 403 });
    expect(requests.filter((r) => r.url === '/orders')).toHaveLength(2);
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);
  });

  it('自定义 maxRetries=2 时允许两次重发', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    createCsrfPlugin({ ...baseOptions, axios: instance, allowRetry: true, maxRetries: 2 });

    await expect(instance.get('/orders')).rejects.toMatchObject({ status: 403 });
    expect(requests.filter((r) => r.url === '/orders')).toHaveLength(3);
  });

  it('csrfTokenApi 自身失败不触发刷新循环', async () => {
    const { createCsrfPlugin } = await freshPlugin();
    const { instance, requests } = createMockInstance((config) => {
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    createCsrfPlugin({ ...baseOptions, axios: instance, allowRetry: true });

    await expect(instance.get('/csrf')).rejects.toMatchObject({ status: 403 });
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);
  });
});
