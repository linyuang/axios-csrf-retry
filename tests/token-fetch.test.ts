// @spec FR-03
// @spec FR-04
// @spec FR-05
// @spec FR-06
import { describe, expect, it } from 'vitest';
import { createMockInstance, freshPlugin, makeResponseError } from './helpers';

const baseOptions = {
  csrfTokenApi: '/csrf',
  csrfInvalidStatus: 403,
  csrfInvalidMessage: 'CSRF invalid',
  allowRetry: false,
};

describe('TDD 循环 3：失效判定、token 拉取、点路径提取与 single-flight', () => {
  it('命中 CSRF 失效后以 GET 请求 csrfTokenApi 并保存 token', async () => {
    const { createCsrfPlugin } = await freshPlugin();
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    const handle = createCsrfPlugin({ ...baseOptions, axios: instance });

    await expect(instance.get('/orders')).rejects.toMatchObject({ status: 403 });
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);
    expect(requests.find((r) => r.url === '/csrf')?.method).toBe('get');
    expect(handle.getToken()).toBe('fresh-token');
  });

  it('支持点路径取值 a.b.x 与数组下标 a.0.x', async () => {
    const { createCsrfPlugin } = await freshPlugin();
    const nested = createMockInstance((config) => {
      if (config.url === '/csrf') return { a: { b: { x: 'nested-token' } } };
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    const handleNested = createCsrfPlugin({
      ...baseOptions,
      axios: nested.instance,
      tokenPath: 'a.b.x',
    });
    await expect(nested.instance.get('/orders')).rejects.toMatchObject({ status: 403 });
    expect(handleNested.getToken()).toBe('nested-token');

    const { createCsrfPlugin: createSecond } = await freshPlugin();
    const indexed = createMockInstance((config) => {
      if (config.url === '/csrf') return { a: [{ x: 'indexed-token' }] };
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    const handleIndexed = createSecond({
      ...baseOptions,
      axios: indexed.instance,
      tokenPath: 'a.0.x',
    });
    await expect(indexed.instance.get('/orders')).rejects.toMatchObject({ status: 403 });
    expect(handleIndexed.getToken()).toBe('indexed-token');
  });

  it('并发 3 个失效请求只触发 1 次 token 拉取（single-flight）', async () => {
    const { createCsrfPlugin } = await freshPlugin();
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'shared-token' };
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    const handle = createCsrfPlugin({ ...baseOptions, axios: instance });

    await Promise.allSettled([
      instance.get('/a'),
      instance.get('/b'),
      instance.get('/c'),
    ]);
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(1);
    expect(handle.getToken()).toBe('shared-token');
  });

  it('路径取值缺失或非字符串时视为刷新失败，不更新 token', async () => {
    const { createCsrfPlugin, setCsrfToken } = await freshPlugin();
    setCsrfToken('old-token');
    const { instance } = createMockInstance((config) => {
      if (config.url === '/csrf') return { data: { token: 123 } };
      throw makeResponseError(config, 403, 'CSRF invalid');
    });
    const handle = createCsrfPlugin({ ...baseOptions, axios: instance, tokenPath: 'data.token' });

    await expect(instance.get('/orders')).rejects.toMatchObject({ status: 403 });
    expect(handle.getToken()).toBe('old-token');
  });

  it('状态码与 message 必须同时匹配，否则不触发 token 拉取', async () => {
    const { createCsrfPlugin } = await freshPlugin();
    const { instance, requests } = createMockInstance((config) => {
      if (config.url === '/csrf') return { token: 'fresh-token' };
      throw makeResponseError(config, config.url === '/wrong-message' ? 403 : 500, 'Other error');
    });
    createCsrfPlugin({ ...baseOptions, axios: instance, csrfInvalidMessage: 'CSRF invalid' });

    await expect(instance.get('/wrong-message')).rejects.toMatchObject({ status: 403 });
    await expect(instance.get('/wrong-status')).rejects.toMatchObject({ status: 500 });
    expect(requests.filter((r) => r.url === '/csrf')).toHaveLength(0);
  });
});
