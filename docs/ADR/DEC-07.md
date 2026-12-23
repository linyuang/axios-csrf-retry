# DEC-07：重试次数校验置于 token 刷新之前

- 状态：Accepted
- 关联需求：`FR-07`、`FR-08`
- 守护测试：`tests/retry-guard.test.ts`、`tests/iteration-final.test.ts`
- 代码锚点：`src/index.ts` 响应错误拦截器开头

## 背景

响应拦截器需要同时满足「防死循环」与「`allowRetry=false` 仍刷新 token」。若先刷新 token 再检查重试上限，达到 `maxRetries` 的请求仍会触发一次无意义的 token 拉取；尤其当 token 接口持续失败时，会放大错误与请求次数。

## 决策

先读取 `getRetryCount(config)` 并计算 `canRetry = options.allowRetry && retries < (options.maxRetries ?? 1)`；仅在 `!options.allowRetry || canRetry` 时才调用 `refreshToken()`。因此达到重试上限后连 token 也不再刷新，而 `allowRetry=false` 仍满足 `!options.allowRetry` 分支。

## 备选方案与否决理由

| 备选 | 否决理由 |
|---|---|
| 先刷新再判断 `canRetry` | 上限后仍多发一次 token 请求，违背 `FR-07` |
| 用 `allowRetry` 直接包裹刷新 | 会破坏 `FR-08` / `DEC-03` |

## 后果

- 正面：重试上限与刷新次数严格受控，无多余网络请求。
- 代价：判断条件 `!options.allowRetry || canRetry` 不够直观，需配合注释与守护测试理解。

## 禁止回退提示

**禁止**重排该分支顺序或把 `refreshToken()` 提到 `canRetry` 计算之前；同时核对 `FR-07`、`FR-08` 与两个守护测试。
