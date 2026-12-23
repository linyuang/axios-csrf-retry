# SDD 双向追溯矩阵

> 本矩阵连接 [SPEC.md](./SPEC.md) 的需求/决策、[ADR/](./ADR/) 的决策记录、`src/index.ts` 锚点与测试。
> **正向**：需求 → 测试 → 代码锚点；**反向**：改动任意代码 → 锚点 → 本矩阵 → 规格与 ADR。
> 由 `npm run trace`（已接入 `npm run verify`）自动校验完整性，禁止手工增删编号后跳过校验。

## 1. 功能需求追溯（FR → 测试 → 代码）

| ID | 需求摘要 | 守护测试 | 代码锚点 |
|---|---|---|---|
| `FR-01` | 请求头注入且不覆盖显式头 | `tests/request-interceptor.test.ts`、`tests/iteration-hardening.test.ts` | `src/index.ts`（`applyHeader`、请求拦截器） |
| `FR-02` | token 接口自身豁免 | `tests/request-interceptor.test.ts`、`tests/iteration-hardening.test.ts` | `src/index.ts`（`isTokenApiRequest`、请求拦截器） |
| `FR-03` | 首次按需获取，不阻塞业务请求 | `tests/request-interceptor.test.ts`、`tests/token-fetch.test.ts` | `src/index.ts`（请求拦截器、`refreshToken`） |
| `FR-04` | `tokenPath` 点路径提取 | `tests/token-fetch.test.ts` | `src/index.ts`（`extractByPath`） |
| `FR-05` | CSRF 失效双条件判定 | `tests/token-fetch.test.ts`、`tests/iteration-lifecycle.test.ts` | `src/index.ts`（`isCsrfError`、响应拦截器） |
| `FR-06` | 并发刷新 single-flight | `tests/token-fetch.test.ts`、`tests/iteration-lifecycle.test.ts` | `src/index.ts`（`refreshToken`） |
| `FR-07` | `allowRetry=true` 刷新后重发与 `maxRetries` 上限 | `tests/retry.test.ts`、`tests/retry-guard.test.ts`、`tests/compatibility.test.ts` | `src/index.ts`（`SKIP_KEY`/`RETRY_KEY`、响应拦截器） |
| `FR-08` | `allowRetry=false` 仍刷新但不重发 | `tests/retry-guard.test.ts`、`tests/iteration-lifecycle.test.ts`、`tests/iteration-final.test.ts` | `src/index.ts`（响应拦截器） |
| `FR-09` | 原始错误透传 | `tests/lifecycle.test.ts`、`tests/iteration-final.test.ts` | `src/index.ts`（响应拦截器） |
| `FR-10` | `eject()` 与幂等安装 | `tests/lifecycle.test.ts`、`tests/iteration-lifecycle.test.ts` | `src/index.ts`（`createCsrfPlugin`、`eject`） |
| `FR-11` | 请求头覆盖与克隆语义 | `tests/iteration-hardening.test.ts` | `src/index.ts`（`applyHeader`、`retryConfig`） |
| `FR-12` | token 接口豁免 URL 归一化 | `tests/iteration-hardening.test.ts` | `src/index.ts`（`normalizeUrl`、`isTokenApiRequest`） |
| `FR-13` | 入口配置校验 | `tests/iteration-hardening.test.ts`、`tests/iteration-final.test.ts` | `src/index.ts`（`validateOptions`） |
| `FR-14` | 启动阶段 token 预设与同步 | `tests/token-store.test.ts`、`tests/lifecycle.test.ts` | `src/index.ts`（`getToken`、`setCsrfToken`） |

## 2. 架构决策追溯（DEC → ADR → 测试 → 代码）

| ID | 决策摘要 | 守护测试 | 代码锚点与 ADR |
|---|---|---|---|
| `DEC-01` | 请求级元数据用字符串键而非 Symbol | `tests/compatibility.test.ts` | `src/index.ts`（`SKIP_KEY`/`RETRY_KEY`）、`docs/ADR/DEC-01.md` |
| `DEC-02` | 全面禁用 `as` / `<T>` 断言 | `tests/iteration-hardening.test.ts`、`tests/iteration-final.test.ts` | `eslint.config.mjs`、`src/index.ts`（`validateOptions`）、`docs/ADR/DEC-02.md` |
| `DEC-03` | `allowRetry=false` 时仍刷新 token | `tests/retry-guard.test.ts` | `src/index.ts`（响应拦截器）、`docs/ADR/DEC-03.md` |
| `DEC-04` | 首次不覆盖显式头、重发克隆 headers 覆盖 | `tests/iteration-hardening.test.ts` | `src/index.ts`（`applyHeader`）、`docs/ADR/DEC-04.md` |
| `DEC-05` | `eject()` 忽略在途刷新结果 | `tests/iteration-lifecycle.test.ts` | `src/index.ts`（`disposed`、`eject`）、`docs/ADR/DEC-05.md` |
| `DEC-06` | 状态码 AND message 双条件判定 | `tests/token-fetch.test.ts`、`tests/iteration-lifecycle.test.ts` | `src/index.ts`（`isCsrfError`）、`docs/ADR/DEC-06.md` |
| `DEC-07` | 重试次数校验置于刷新之前 | `tests/retry-guard.test.ts`、`tests/iteration-final.test.ts` | `src/index.ts`（响应拦截器）、`docs/ADR/DEC-07.md` |
| `DEC-08` | 原始错误透传，刷新失败不包装 | `tests/lifecycle.test.ts`、`tests/iteration-final.test.ts` | `src/index.ts`（响应拦截器）、`docs/ADR/DEC-08.md` |
| `DEC-09` | 无 token 时不阻塞业务请求 | `tests/request-interceptor.test.ts`、`tests/token-fetch.test.ts` | `src/index.ts`（请求拦截器）、`docs/ADR/DEC-09.md` |

## 3. 反向溯源方法

1. 在 `src/index.ts` 找到改动处的 `@spec` / `@decision` / `@guard` 注释。
2. 按编号查 `docs/SPEC.md` 与对应的 `docs/ADR/DEC-xx.md`，确认是「扩展」还是「修订」。
3. 按 `docs/PLAN.md` 与本节矩阵找到守护测试，先写失败用例（RED），再改实现。
4. 提交备注附 `[FR-xx][DEC-xx]`，让 `git log` 也能反查决策出处。
