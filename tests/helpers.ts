import axios, {
  AxiosError,
  AxiosHeaders,
  type InternalAxiosRequestConfig,
} from 'axios';
import { vi } from 'vitest';

export interface MockInstance {
  instance: ReturnType<typeof axios.create>;
  requests: InternalAxiosRequestConfig[];
}

export function createMockInstance(
  handler: (config: InternalAxiosRequestConfig) => Promise<unknown> | unknown,
): MockInstance {
  const requests: InternalAxiosRequestConfig[] = [];
  const instance = axios.create({
    adapter: async (config) => {
      requests.push(config);
      const data = await handler(config);
      return {
        data,
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    },
  });
  return { instance, requests };
}

export function makeResponseError(
  config: InternalAxiosRequestConfig,
  status: number,
  message: unknown,
  data: Record<string, unknown> = { message },
): AxiosError {
  const response = {
    data,
    status,
    statusText: '',
    headers: {},
    config,
  };
  return new AxiosError('Request failed', String(status), config, undefined, response);
}

export function getHeader(config: InternalAxiosRequestConfig, name: string): unknown {
  return AxiosHeaders.from(config.headers).get(name);
}

/** 每个测试获取全新的模块状态，避免全局 token 在用例间泄漏 */
export async function freshPlugin() {
  vi.resetModules();
  return import('../src/index');
}
