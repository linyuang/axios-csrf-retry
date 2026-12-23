# DEC-06：采用状态码 AND message 双条件判定 CSRF 失效

- 状态：Accepted
- 关联需求：`FR-05`
- 守护测试：`tests/token-fetch.test.ts`、`tests/iteration-lifecycle.test.ts`
- 代码锚点：`src/index.ts` 中 `isCsrfError`

## 背景

服务端对 CSRF 失效与非 CSRF 的 403（如权限不足）可能使用同一状态码。若仅凭状态码触发刷新，会把权限错误误判为 CSRF 失效，导致无谓的 token 拉取与重发。

## 决策

仅当 `isAxiosError<unknown>(error)`、状态码严格等于 `csrfInvalidStatus`，且 `response.data` 为对象、`data.message` 为字符串并包含 `csrfInvalidMessage` 时，才判定为 CSRF 失效；任一条件不满足则原样 reject。message 采用子串匹配以兼容服务端附带上下文信息。

## 备选方案与否决理由

| 备选 | 否决理由 |
|---|---|
| 仅匹配状态码 | 403 权限错误被误伤，触发无效刷新 |
| status OR message 任一匹配 | 更宽松，误伤面更大 |
| 精确相等匹配 message | 服务端常附带 traceId/上下文，过于脆弱 |

## 后果

- 正面：误判率低，配置可由后端错误契约精确控制。
- 代价：要求服务端返回可识别的 `data.message`；不支持从响应头传递错误码（属 `OUT` 范围外扩展）。

## 禁止回退提示

**禁止**把 `&&` 改为 `||` 或删去 message 检查；反向用例见 `tests/iteration-lifecycle.test.ts`。
