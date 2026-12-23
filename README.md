# axios-csrf-retry

基于 axios 拦截器的 TypeScript 插件：自动获取 / 注入 CSRF token，在校验失效时刷新 token 并按配置重发失败请求。

## 安装

```bash
npm install axios-csrf-retry axios
```

## 快速使用

```ts
import axios from 'axios';
import { createCsrfPlugin, setCsrfToken } from 'axios-csrf-retry';

// 应用启动时若已拿到 token（如 SSR 注入），直接设置，跳过首次探测请求
setCsrfToken('initial-token');

const api = axios.create({ baseURL: '/api', withCredentials: true });

const csrf = createCsrfPlugin({
  axios: api,
  csrfTokenApi: '/csrf-token',
  csrfInvalidStatus: 403,
  csrfInvalidMessage: 'CSRF token invalid',
  allowRetry: true,
  // tokenPath: 'data.token',   // 默认 'token'，支持 'a.b.x'、'a.0.x'
  // tokenHeader: 'X-CSRF-Token',
  // maxRetries: 1,
});

// 卸载拦截器
// csrf.eject();
```

## 配置项

| 字段 | 类型 | 必填 | 默认值 | 说明 |
|---|---|---|---|---|
| `axios` | `AxiosInstance` | 是 | — | axios 实例或 axios 本身 |
| `csrfTokenApi` | `string` | 是 | — | 获取 token 的 GET 地址 |
| `csrfInvalidStatus` | `number` | 是 | — | CSRF 校验失败状态码 |
| `csrfInvalidMessage` | `string` | 是 | — | 失败响应 `data.message` 需包含的子串 |
| `allowRetry` | `boolean` | 是 | — | 是否允许重发失败请求 |
| `tokenPath` | `string` | 否 | `'token'` | 从 `response.data` 取值的点路径，支持数组下标 |
| `tokenHeader` | `string` | 否 | `'X-CSRF-Token'` | 注入的请求头名 |
| `maxRetries` | `number` | 否 | `1` | 单请求最大重发次数 |

## 行为说明

- 仅当 `status === csrfInvalidStatus` **且** `data.message` 包含 `csrfInvalidMessage` 时触发刷新。
- `allowRetry: false` 时仍刷新 token 供后续请求使用，但当前请求原样 reject。
- 并发失效请求共享一次 token 刷新（single-flight）；刷新后仍失败不会无限重试。
- 非 CSRF 错误、token 刷新失败均原样透传原始错误。
- `csrfTokenApi` 自身请求自动豁免（支持带 query / baseURL 归一化），不会递归拦截。
- 入口配置非法值会抛出 `TypeError` / `RangeError`；兼容 axios 1.x 全系列（含 1.7.x）。
- 另导出 `getToken()` 读取全局最新 token；实例刷新后的 token 用 `handle.getToken()` 读取。

## 开发

```bash
npm install
npm run verify   # typecheck + lint + test + build + trace
npm run lint     # 严格禁止 as / <T> 类型断言
npm run trace    # 校验 SDD 需求追溯链（SPEC / ADR / 锚点 / 测试 / 矩阵）
```

类型安全规则见 [AGENTS.md](./AGENTS.md) §2.1：禁止 `as` 强行断言，统一使用类型守卫、`in` 窄化、显式类型标注与 `satisfies`。

SDD 与协作：需求唯一事实源见 [docs/SPEC.md](./docs/SPEC.md)，专门写法的决策依据见 [docs/ADR/](./docs/ADR/)，
双向追溯矩阵见 [docs/TRACEABILITY.md](./docs/TRACEABILITY.md)；参与开发前请先读 [AGENTS.md](./AGENTS.md)（含 §2.5 变更门禁与 §2.6 头脑风暴默认策略）。
仓库自带项目级工程方法论技能 `.workbuddy/skills/superpowers/`，以本仓库为工作区打开即可自动加载，无需本地安装。立意与计划见 [docs/DESIGN.md](./docs/DESIGN.md)、[docs/PLAN.md](./docs/PLAN.md)。
