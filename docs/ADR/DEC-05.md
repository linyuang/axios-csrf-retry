# DEC-05：`eject()` 忽略在途刷新结果

- 状态：Accepted
- 关联需求：`FR-10`
- 守护测试：`tests/iteration-lifecycle.test.ts`
- 代码锚点：`src/index.ts` 中 `disposed` 与 `eject()`

## 背景

`eject()` 卸载拦截器时，可能已有响应错误拦截器正在 `await refreshToken()`。若刷新完成后继续执行重发，会出现「插件已卸载却仍发出请求」的语义矛盾。

## 决策

实例内维护 `disposed` 标志，`eject()` 时置为 `true`；在途刷新返回后先检查 `disposed || token === null`，condition 成立则直接以原始错误 reject，不再重发。`disposed` 为实例局部变量，不影响其他 axios 实例上的插件。

## 备选方案与否决理由

| 备选 | 否决理由 |
|---|---|
| AbortController 取消在途刷新 | 会取消底层 token 请求，影响同一时刻其它仍存活的插件实例 |
| 不处理，依赖拦截器已卸载 | 已进入的 async 回调不会被 eject 中断，仍会重发 |

## 后果

- 正面：`eject()` 语义彻底，无卸载后幽灵请求。
- 代价：需多维护一个布尔状态并在正确位置检查。

## 禁止回退提示

**禁止**移除 `disposed` 检查或将其提升为全局标志；修改 `eject()` 前先核对 `FR-10` 与 `tests/iteration-lifecycle.test.ts`。
