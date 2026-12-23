# DEC-08：原始错误透传，刷新失败不包装

- 状态：Accepted
- 关联需求：`FR-09`
- 守护测试：`tests/lifecycle.test.ts`、`tests/iteration-final.test.ts`
- 代码锚点：`src/index.ts` 响应错误拦截器 `catch` 分支

## 背景

CSRF 失效后若 token 刷新接口本身报错，拦截器可能抛出刷新错误或包装后的新错误，导致调用方无法识别原本的业务失败（如 403 的具体 body、traceId）。并发失效场景下，多个请求应各自收到自己最初的错误对象。

## 决策

非 CSRF 错误、token 刷新失败、超出重试上限、`eject()` 后的在途请求，一律 `Promise.reject(error)`，其中 `error` 是当前请求最初收到的原始错误对象身份；`catch` 中吞掉刷新异常但绝不替换 reject 原因。并发测试使用 `toBe` 断言错误对象身份。

## 备选方案与否决理由

| 备选 | 否决理由 |
|---|---|
| 抛出 token 刷新错误 | 掩盖业务错误，且刷新错误往往是并发共享的同一个对象 |
| 包装为 `new Error('CSRF refresh failed', { cause: error })` | 破坏调用方既有的 `isAxiosError` 判断与错误身份断言 |

## 后果

- 正面：调用方错误处理契约稳定，不受插件内部刷新流程影响。
- 代价：刷新接口本身的故障不会直接抛给调用方，需通过服务端日志或监控排查。

## 禁止回退提示

**禁止**在 `catch` 中 `throw` 刷新错误或构造新 Error 替代 `error`；错误断言优先用 `toBe` 而非 `toMatchObject`。
