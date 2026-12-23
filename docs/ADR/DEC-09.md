# DEC-09：无 token 时不阻塞业务请求，先发出再按需探测

- 状态：Accepted
- 关联需求：`FR-03`、`FR-14`
- 守护测试：`tests/request-interceptor.test.ts`、`tests/token-fetch.test.ts`
- 代码锚点：`src/index.ts` 请求拦截器

## 背景

应用启动时若未调用 `setCsrfToken`，插件尚未持有 token。此时有两种策略：在请求拦截器中先 `await GET csrfTokenApi` 再放行业务请求，或直接放行、等响应命中 CSRF 失效后再按需拉取。

## 决策

请求拦截器在无 token 时**不阻塞**业务请求，直接返回原 config。仅在响应错误拦截器判定 CSRF 失效后才触发 `GET csrfTokenApi`。应用若已提前持有 token，通过 `setCsrfToken(token)` 预设即可跳过首次探测。

## 备选方案与否决理由

| 备选 | 否决理由 |
|---|---|
| 请求拦截器异步 await token 拉取 | 所有请求都被 token 接口阻塞，且并发下需额外 single-flight；即便业务请求无需 CSRF 也强制多发一次 |
| 创建插件时立即拉取 token | 违背用户「启动阶段直接设置 token 不必走检测逻辑」的诉求，且引入初始化时序问题 |

## 后果

- 正面：无 token 时不会拖慢或阻塞首个业务请求；预设 token 时完全无探测开销。
- 代价：未预设 token 的业务请求可能先失败一次再重发（在 `allowRetry=true` 下对调用方透明；`allowRetry=false` 下需由后续请求受益）。

## 禁止回退提示

**禁止**把请求拦截器改成 `async` 并在无 token 时 `await refreshToken()`；如需改变首次获取策略，必须先修订 `FR-03` 与本 ADR。
