# 规格说明书（SDD 唯一事实源）

> **SDD（Spec-Driven Development）约定**：本文件是项目需求的唯一事实源。
> `FR-xx` 为功能需求，`OUT-xx` 为非目标，`DEC-xx` 为架构决策（详见 `docs/ADR/`）。
> **ID 一旦分配永久不复用、不重排**；需求变更时以 `SUPERSEDED` 标注旧条目并新增新 ID，
> 禁止原地改写语义后沿用旧 ID（否则代码锚点与追溯矩阵会失真）。
> 任何代码改造前必须按 `AGENTS.md` §2.5 完成需求溯源。

## 1. 功能需求（FR）

| ID | 需求描述 | 验收要点 |
|---|---|---|
| `FR-01` | 请求拦截器在持有 token 时向业务请求注入 `tokenHeader` | 调用方已显式设置同名头时不覆盖 |
| `FR-02` | `csrfTokenApi` 自身请求豁免注入与失效重试 | 避免递归死循环 |
| `FR-03` | 首次 token 按需获取 | 无 token 时不阻塞业务请求直接发出；仅当响应命中 CSRF 失效判定后才 `GET csrfTokenApi`。启动阶段已调用 `setCsrfToken` 则不触发该探测 |
| `FR-04` | `tokenPath` 点路径提取 | 按 `.` 分段在 `response.data` 取值，数字段可作数组下标或对象键；取不到非空字符串视为刷新失败；默认 `'token'` |
| `FR-05` | CSRF 失效双条件判定 | `error.response.status === csrfInvalidStatus` **AND** `typeof data.message === 'string'` 且包含 `csrfInvalidMessage`；任一不满足则原样 reject |
| `FR-06` | 并发刷新 single-flight | 并发失效请求共享同一个刷新 Promise；无论成功或失败，结束后清空缓存以允许后续再次刷新 |
| `FR-07` | `allowRetry=true` 刷新后重发 | 刷新成功后以新 token 重发原请求并保留请求上下文；单请求重发次数达到 `maxRetries`（默认 1）后不再刷新也不再重发 |
| `FR-08` | `allowRetry=false` 语义 | 仍刷新 token 供后续请求使用，但当前失败请求原样 reject |
| `FR-09` | 错误语义 | 非 CSRF 错误、token 刷新失败、超出重试上限，一律以**原始错误** reject，不包装掩盖业务错误 |
| `FR-10` | 生命周期与幂等安装 | `eject()` 卸载请求/响应拦截器、忽略在途刷新结果（不再重发）；对同一 axios 实例重复安装时先卸载旧实例 |
| `FR-11` | 请求头覆盖语义 | 首次注入不覆盖调用方显式设置的同名头；重发时克隆 headers 并以新 token 覆盖旧头，不污染原始 `error.config.headers` |
| `FR-12` | token 接口豁免归一化 | 按 `baseURL + url` 去 query/hash 与末尾斜杠后比较，兼容带查询参数、绝对 URL 与 baseURL 组合 |
| `FR-13` | 入口配置校验 | `csrfTokenApi` / `csrfInvalidMessage` / `tokenPath` / `tokenHeader` 为非空字符串，`csrfInvalidStatus` 为有限数字，`allowRetry` 为布尔，`maxRetries` 为非负安全整数，`options.axios` 提供两套拦截器 `use`；非法值抛 `TypeError` / `RangeError` |
| `FR-14` | 启动阶段 token 预设 | `setCsrfToken(token)` 在创建插件前或后调用均生效，并同步到所有活跃插件实例；`getToken()` 读取全局最新 token，实例级 token 通过 `handle.getToken()` 读取 |

## 2. 非目标（OUT）

| ID | 非目标 |
|---|---|
| `OUT-01` | 不负责 Cookie / `withCredentials` 配置（由调用方在 axios 实例上设置） |
| `OUT-02` | 不做 token 本地持久化（localStorage / sessionStorage） |
| `OUT-03` | 不接管除 CSRF 失效以外的通用网络重试（超时、5xx 等） |
| `OUT-04` | 不支持 axios 0.x（仅 `axios ^1.x`） |

## 3. 架构决策索引（DEC）

每个「反直觉但有意为之」的专门写法都有独立 ADR，禁止在未修订决策的情况下「顺手优化」。

| ID | 决策标题 | 守护测试 |
|---|---|---|
| `DEC-01` | 请求级元数据使用可枚举字符串键而非 Symbol | `tests/compatibility.test.ts` |
| `DEC-02` | 全面禁用 `as` / `<T>` 类型断言 | `npm run lint` + 全量测试 |
| `DEC-03` | `allowRetry=false` 时仍刷新 token | `tests/retry-guard.test.ts` |
| `DEC-04` | 首次注入不覆盖显式头、重发克隆 headers 覆盖 | `tests/iteration-hardening.test.ts` |
| `DEC-05` | `eject()` 忽略在途刷新结果 | `tests/iteration-lifecycle.test.ts` |
| `DEC-06` | 采用状态码 AND message 双条件判定 | `tests/token-fetch.test.ts`、`tests/iteration-lifecycle.test.ts` |
| `DEC-07` | 重试次数校验置于 token 刷新之前 | `tests/retry-guard.test.ts`、`tests/iteration-final.test.ts` |
| `DEC-08` | 原始错误透传，刷新失败不包装 | `tests/lifecycle.test.ts`、`tests/iteration-final.test.ts` |
| `DEC-09` | 无 token 时不阻塞业务请求，先发出再按需探测 | `tests/request-interceptor.test.ts`、`tests/token-fetch.test.ts` |

## 4. 追溯关系

`FR-xx` / `DEC-xx` → `docs/TRACEABILITY.md`（双向矩阵）→ 测试文件与 `src/index.ts` 中的 `@spec` / `@decision` 锚点 → 中英双语提交备注中的 `[FR-xx][DEC-xx]` 标记。自动化校验命令：`npm run trace`（并已接入 `npm run verify`）。
