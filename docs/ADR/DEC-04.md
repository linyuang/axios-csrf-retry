# DEC-04：首次注入不覆盖显式头、重发克隆 headers 覆盖

- 状态：Accepted
- 关联需求：`FR-01`、`FR-11`
- 守护测试：`tests/iteration-hardening.test.ts`、`tests/request-interceptor.test.ts`
- 代码锚点：`src/index.ts` 中 `applyHeader` 与 `retryConfig`

## 背景

请求拦截器首次注入 token 时，调用方可能已为特定请求显式指定同名头（如使用另一套临时凭证）；而 CSRF 失效重发时，若仍携带旧 token 则必然再次失败。同时，原地修改 `error.config.headers` 会污染调用方持有的原始错误对象。

## 决策

统一通过 `applyHeader` 用 `new AxiosHeaders(config.headers)` 克隆后设置：
- 首次注入 `overwrite=false`，已有同名头则原样返回；
- 重发时 `overwrite=true`，以新 token 覆盖旧头，并生成新的配置对象（不修改 `error.config.headers`）。

## 备选方案与否决理由

| 备选 | 否决理由 |
|---|---|
| 总是覆盖同名头 | 破坏调用方对单个请求的显式控制（`FR-01`） |
| 直接 `config.headers[name] = token` | 污染原始 `error.config`，违反 `FR-11` |

## 后果

- 正面：调用方显式头与自动重发语义兼得，错误对象保持不可变。
- 代价：每次注入都会克隆 headers，略有对象分配开销（可忽略）。

## 禁止回退提示

**禁止**在响应拦截器里直接改写 `error.config.headers`；任何 headers 变更必须经 `applyHeader` 克隆完成。
