// @spec FR-14
import { describe, expect, it } from 'vitest';
import { createMockInstance, freshPlugin } from './helpers';

describe('TDD 循环 1：token 存储与 setCsrfToken', () => {
  it('setCsrfToken 设置后 getToken 返回该 token', async () => {
    const { setCsrfToken, getToken } = await freshPlugin();
    setCsrfToken('abc');
    expect(getToken()).toBe('abc');
  });

  it('setCsrfToken 拒绝非字符串或空字符串', async () => {
    const { setCsrfToken } = await freshPlugin();
    expect(typeof setCsrfToken).toBe('function');
    expect(() => setCsrfToken('')).toThrow(TypeError);
    expect(() => setCsrfToken('   ')).toThrow(TypeError);
    // @ts-expect-error 运行时校验非字符串入参
    expect(() => setCsrfToken(123)).toThrow(TypeError);
  });

  it('创建插件前调用 setCsrfToken 时，插件初始 token 生效', async () => {
    const { setCsrfToken, createCsrfPlugin } = await freshPlugin();
    setCsrfToken('pre-token');
    const { instance } = createMockInstance(() => ({ ok: true }));
    const handle = createCsrfPlugin({
      axios: instance,
      csrfTokenApi: '/csrf',
      csrfInvalidStatus: 403,
      csrfInvalidMessage: 'CSRF invalid',
      allowRetry: false,
    });
    expect(handle.getToken()).toBe('pre-token');
  });

  it('实例级 setToken 仅更新当前实例，全局 setCsrfToken 同步所有活跃实例', async () => {
    const { setCsrfToken, getToken, createCsrfPlugin } = await freshPlugin();
    const a = createMockInstance(() => ({ ok: true }));
    const b = createMockInstance(() => ({ ok: true }));
    const handleA = createCsrfPlugin({
      axios: a.instance,
      csrfTokenApi: '/csrf',
      csrfInvalidStatus: 403,
      csrfInvalidMessage: 'CSRF invalid',
      allowRetry: false,
    });
    const handleB = createCsrfPlugin({
      axios: b.instance,
      csrfTokenApi: '/csrf',
      csrfInvalidStatus: 403,
      csrfInvalidMessage: 'CSRF invalid',
      allowRetry: false,
    });

    handleA.setToken('only-a');
    expect(handleA.getToken()).toBe('only-a');
    expect(handleB.getToken()).toBeNull();
    expect(getToken()).toBeNull();

    setCsrfToken('global-token');
    expect(getToken()).toBe('global-token');
    expect(handleA.getToken()).toBe('global-token');
    expect(handleB.getToken()).toBe('global-token');
  });
});
