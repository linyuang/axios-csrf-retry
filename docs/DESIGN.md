# 立意与立案：axios-csrf-retry

> **SDD 提示**：需求唯一事实源为 [SPEC.md](./SPEC.md)（`FR-xx` / `OUT-xx` / `DEC-xx`）。
> 本文件保留立意、架构与背景说明；行为规约条目以 SPEC.md 中的稳定 ID 为准，
> 修改任何行为前请先按 `AGENTS.md` §2.5 完成需求溯源。

## 1. 立意（Why）

前后端分离场景下，服务端常以「CSRF token + Cookie」校验写请求：token 过期或轮换后，服务端返回特定状态码与业务 message。若每个业务调用方各自处理「刷新 token → 重发原请求」，会造成逻辑重复、并发刷新竞态和死循环风险。

本插件以 axios 拦截器为唯一入口，将 **CSRF token 自动获取 / 注入 / 失效刷新 / 失败请求重发** 收敛为一个可配置的 TypeScript 库。

## 2. 目标（Goals）

- 暴露 `createCsrfPlugin(options)` 与 `setCsrfToken(token)` 两个主入口。
- 应用启动时若已持有 token，可直接 `setCsrfToken(token)`，跳过首次探测请求。
- token 来源为 `GET csrfTokenApi`，取值链路由 `tokenPath` 配置（点路径，支持数组下标，如 `a.b.x`、`a.0.x`）。
- CSRF 失效判定：`status === csrfInvalidStatus` **AND** `response.data.message` 包含 `csrfInvalidMessage`。
- 支持 `allowRetry` 控制是否重发失败请求。
- 防止死循环、防止并发重复刷新、原样透传非 CSRF 错误。
- 严格 TDD：每个行为先有失败测试，再有最小实现，REFACTOR 后全绿提交。

## 3. 非目标（Non-goals）

- `OUT-01`：不负责 Cookie / `withCredentials` 配置（由调用方在 axios 实例上设置）。
- `OUT-02`：不做 token 的本地持久化（localStorage / sessionStorage）。
- `OUT-03`：不接管除 CSRF 失效以外的通用网络重试（超时、5xx 等）。
- `OUT-04`：不支持 axios 0.x（仅 `axios ^1.x`）。

## 4. 公共 API 契约

```ts
export interface CsrfPluginOptions {
  axios: AxiosInstance;          // axios 实例或 axios 本身
  csrfTokenApi: string;          // 获取 token 的 GET 地址
  csrfInvalidStatus: number;     // CSRF 校验失败状态码
  csrfInvalidMessage: string;    // CSRF 校验失败 message（子串匹配）
  allowRetry: boolean;           // 是否允许失败请求重发
  tokenPath?: string;            // 从 response.data 取值的点路径，默认 'token'
  tokenHeader?: string;          // 注入的请求头名，默认 'X-CSRF-Token'
  maxRetries?: number;           // 单请求最大重发次数，默认 1
}

export interface CsrfPluginHandle {
  setToken(token: string): void; // 实例级设置 token
  getToken(): string | null;     // 读取当前 token
  eject(): void;                 // 卸载拦截器
}

export function createCsrfPlugin(options: CsrfPluginOptions): CsrfPluginHandle;
export function setCsrfToken(token: string): void; // 全局/启动阶段设置 token
export function getToken(): string | null;         // 读取全局最新 token
export default createCsrfPlugin;
```

## 5. 行为规约（引用 SPEC.md 稳定 ID）

以下条目与 [SPEC.md](./SPEC.md) §1 一一对应，仅供背景阅读；**以 SPEC.md 为唯一事实源**。

1. `FR-01` **token 注入**：请求拦截器在持有 token 时写入 `tokenHeader`；调用方已显式设置该头时不覆盖。
2. `FR-02` **token 接口豁免**：`csrfTokenApi` 自身的请求跳过注入与失效重试，避免递归。
3. `FR-03` **首次获取**：无 token 时，请求拦截器不阻塞业务请求直接发出；仅当响应命中 CSRF 失效判定后，才 `GET csrfTokenApi` 获取 token 并处理重发。若应用启动时已调用 `setCsrfToken`，则不触发该次探测。
4. `FR-04` **路径提取**：`tokenPath` 按 `.` 分段，在 `response.data` 上逐级取值；数字段作为数组下标或对象键；取不到字符串或空串视为刷新失败。
5. `FR-05` **失效判定**：`error.response.status === csrfInvalidStatus` 且 `typeof error.response.data?.message === 'string'` 且包含 `csrfInvalidMessage`。
6. `FR-06` **single-flight**：并发失效请求共享同一个刷新 Promise；刷新失败后清空缓存，允许后续请求再次刷新。
7. `FR-07` **allowRetry=true**：刷新成功后以新 token 重发原请求；重发次数达到 `maxRetries`（默认 1）仍失效则拒绝，不再刷新重发。
8. `FR-08` **allowRetry=false**：仍刷新 token 供后续请求使用，但当前失败请求原样 reject。
9. `FR-09` **错误语义**：非 CSRF 错误、token 刷新失败、超出重试上限，一律以**原始错误** reject，不掩盖业务错误。
10. `FR-10` **生命周期**：`eject()` 卸载请求/响应拦截器并注销实例、忽略在途刷新结果（不再重发）；对同一 axios 实例重复 `createCsrfPlugin` 时先卸载旧实例（幂等）。
11. `FR-11` **请求头覆盖语义**：首次注入不覆盖调用方显式设置的同名头；重发时以刷新后的 token 覆盖旧 token 头（否则必然复用失效 token），且克隆 headers 不污染原始错误对象。
12. `FR-12` **token 接口豁免归一化**：按 `baseURL + url` 去掉 query/hash 与末尾斜杠后比较，兼容带查询参数、绝对 URL 与 baseURL 组合。
13. `FR-13` **入口配置校验**：`csrfTokenApi`、`csrfInvalidMessage` 为非空字符串，`csrfInvalidStatus` 为有限数字，`allowRetry` 为布尔，`tokenPath`/`tokenHeader` 为非空字符串，`maxRetries` 为非负安全整数；非法值抛出 `TypeError` 或 `RangeError`。
14. `FR-14` **启动阶段 token 预设**：`setCsrfToken(token)` 在创建插件前或后调用均生效，并同步到所有活跃插件实例。

## 6. 架构与关键不变量

- 核心实现集中在 `src/index.ts`（单文件实现，行数随迭代增长，以源码为准），避免过早抽象。
- 模块级 `globalToken` + `activeHandles: Set<CsrfPluginHandle>` 保证 `setCsrfToken` 在创建插件前后调用都生效；`getToken()` 返回全局最新 token。
- 重试状态通过 config 上可枚举字符串键（`__csrfRetryCount` / `__csrfSkip`）传递：axios 1.x 全系列 `mergeConfig` 均保留 `Object.keys`，避免旧版（如 1.7.x）丢弃 Symbol 导致无限重发。
- 测试使用 `axios.create({ adapter })` 自定义内存适配器，无真实网络依赖，可精确断言请求次数、头信息与错误对象。
- **类型安全规约**：ESLint 启用 `@typescript-eslint/consistent-type-assertions: ['error', { assertionStyle: 'never' }]`，`src/` 与 `tests/` 全面禁用 `as` / `<T>` 断言；通过类型守卫（`isRecord`、`isAxiosError`、`asserts`）、`in` 窄化、泛型、显式类型标注和 `satisfies` 完成类型推导。仅负向运行时校验测试可用带说明的 `@ts-expect-error`。
- **可读性与规则沉淀规约**：源码必须包含文件头概述、导出 API 的 JSDoc 与关键逻辑的「为什么」注释；用户后续每项可泛化的纠正/补充须总结进 `AGENTS.md` 开发规则并同步相关文档；Git 提交备注采用中英双语 `<type>(<scope>): <English> | <中文>`，不改写已推送历史；SDD 改造后提交备注需附 `[FR-xx][DEC-xx]` 标识。
- **架构决策守护**：`DEC-01`…`DEC-09` 中每一项专门写法均在 `docs/ADR/` 有独立决策记录，禁止在未修订 SPEC/ADR 的情况下回退或「顺手优化」，详见 `SPEC.md` §3 与 `AGENTS.md` §2.5。

## 7. 迭代路线（TDD 循环）

| 循环 | 行为 | 对应测试 |
|---|---|---|
| 1 | `setCsrfToken` / `getToken` 与入参校验 | `token-store.test.ts` |
| 2 | 请求拦截器注入头、豁免 token API、不覆盖已有头 | `request-interceptor.test.ts` |
| 3 | 失效判定、GET 拉取 token、点路径提取（含数组下标）、single-flight | `token-fetch.test.ts` |
| 4 | 刷新 + 重发（`allowRetry=true`）与请求上下文保留 | `retry.test.ts` |
| 5 | `allowRetry=false` 与 `maxRetries` 防死循环 | `retry-guard.test.ts` |
| 6 | 错误透传、刷新失败语义、`eject`、重复安装幂等 | `lifecycle.test.ts` |
| 7 | 迭代：兼容 axios 1.7.x `mergeConfig` 丢弃 Symbol | `compatibility.test.ts` |
| 8 | 迭代：URL 归一化豁免、入口配置校验、headers 克隆 | `iteration-hardening.test.ts` |
| 9 | 迭代：`eject` 忽略在途刷新、并发失败与双条件反向用例 | `iteration-lifecycle.test.ts` |
| 10 | 终审修订：`allowRetry=false` + `maxRetries=0` 边界、axios 校验、并发错误身份 | `iteration-final.test.ts` |
| 11 | 类型安全迭代：启用 ESLint 禁断言规则，清零全部 `as` | `npm run lint` + 全量测试 |
| 16 | SDD：抽取 `FR-xx` / `OUT-xx` / `DEC-xx` 稳定编号 | `docs/SPEC.md` |
| 17 | SDD：建立 ADR 决策记录与源码锚点 | `docs/ADR/`、`src/index.ts` |
| 18 | SDD：双向追溯矩阵与自动校验（TDD） | `tests/sdd-traceability.test.ts`、`scripts/check-traceability.mjs` |
| 19 | SDD：变更门禁与开发规则同步 | `AGENTS.md` §2.5 |
| 20 | SDD：门禁防绕过与守护测试锚点对齐（评审驱动） | `tests/sdd-traceability.test.ts`、`scripts/check-traceability.mjs` |
| 21 | SDD：内置项目级工程技能与头脑风暴默认策略 | `.workbuddy/skills/superpowers/`、`AGENTS.md` §2.6 |

## 8. 已知限制

- 点路径提取仅针对 JSON 响应体，不支持从响应头提取（如需可后续迭代 `tokenHeaderFromResponse`）。
- 全局 `setCsrfToken` 会同步到所有活跃插件实例；同一进程内多套不同 CSRF 后端需分别使用实例级 `handle.setToken`。
- `getToken()` 返回全局最新 token；实例刷新后的 token 通过 `handle.getToken()` 读取。
