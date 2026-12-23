# DEC-03：`allowRetry=false` 时仍刷新 token

- 状态：Accepted
- 关联需求：`FR-08`
- 守护测试：`tests/retry-guard.test.ts`、`tests/iteration-final.test.ts`
- 代码锚点：`src/index.ts` 响应错误拦截器

## 背景

用户可配置 `allowRetry` 控制是否重发失败的 CSRF 请求。规格讨论时需明确：关闭重发是否意味着连 token 刷新也一并关闭？

## 决策

`allowRetry=false` 仅禁止重发**当前**失败请求，仍执行一次 token 刷新，供后续业务请求使用；当前失败请求以原始错误 reject。即使 `maxRetries=0`，该语义依然成立。

## 备选方案与否决理由

| 备选 | 否决理由 |
|---|---|
| `allowRetry=false` 时完全跳过刷新 | 后续请求仍会重复命中 CSRF 失效，插件退化为无意义拦截 |
| 静默吞掉当前错误 | 违反 `FR-09` 原始错误透传，掩盖业务失败 |

## 后果

- 正面：关闭自动重发仍能保证 token 保持新鲜，调用方可自行决定何时重试。
- 代价：请求次数与 token 刷新次数不完全等价，排查时需区分两个概念。

## 禁止回退提示

**禁止**把 `allowRetry` 直接作为是否调用 `refreshToken()` 的前置条件；修改该分支前先核对 `FR-08` 与 `tests/retry-guard.test.ts`。
