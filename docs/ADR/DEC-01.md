# DEC-01：请求级元数据使用可枚举字符串键而非 Symbol

- 状态：Accepted
- 关联需求：`FR-07`
- 守护测试：`tests/compatibility.test.ts`
- 代码锚点：`src/index.ts` 中 `SKIP_KEY` / `RETRY_KEY`

## 背景

需要在 axios 请求配置上传递两个内部标记：是否为插件内部 token 拉取请求、当前请求已重发次数。初版使用 `Symbol('csrfSkip')` 与 `Symbol('csrfRetryCount')`，在 axios 1.23.0 下测试全绿。

评审发现 `peerDependencies` 声明 `axios ^1.0.0`，而 axios 1.7.x 的 `mergeConfig` 仅遍历 `Object.keys`，会丢弃 Symbol 键。结果是重发时重试计数归零，遇到持续 CSRF 失效会无限刷新重发。

## 决策

改用可枚举字符串键 `__csrfSkip` 与 `__csrfRetryCount`，通过 `in` 窄化 + 运行时类型校验读取（遵守 `DEC-02` 禁断言规则）。键名带 `__csrf` 前缀以降低与业务配置冲突的概率。

## 备选方案与否决理由

| 备选 | 否决理由 |
|---|---|
| 保留 Symbol，收窄 peerDependencies 至 `^1.8.0` | 无故缩小兼容范围，且用户可能在锁文件中仍使用 1.7.x |
| 用闭包 `Map<config, count>` 记录重试次数 | 重发时 axios 会生成新 config 对象，键会失配；且易造成内存泄漏 |
| 自定义 header 传计数 | 污染真实网络请求，存在安全与调试隐患 |

## 后果

- 正面：兼容 axios 1.x 全系列；`tests/compatibility.test.ts` 模拟 `Object.entries` 剥离 Symbol 的行为，永久守护该回归。
- 代价：配置对象上出现两个内部字符串字段，读取时必须做类型防御（`getRetryCount` 已处理非法值）。

## 禁止回退提示

**禁止**将这两个键改回 `Symbol`，也禁止移除 `tests/compatibility.test.ts`。若未来 axios 不再兼容字符串键，必须先新增 ADR 并修订 `FR-07` 与守护测试。
