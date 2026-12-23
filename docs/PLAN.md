# 实施计划（TDD / 每任务 2-5 分钟）

> 纪律：每个任务必须先写失败测试并亲眼看到 RED，再写最小实现转 GREEN，重构后仍 GREEN，然后提交。
> 测试前写出的业务代码一律删除，从测试重新推导实现。

## 阶段 0：工程基线

### 任务 0：脚手架与依赖
- 文件路径：`package.json`、`tsconfig.json`、`vitest.config.ts`、`tsup.config.ts`、`.gitignore`
- 要做的：配置 TypeScript strict、Vitest、tsup 双格式构建、axios peerDependency。
- 验证：`npm install && npm run typecheck && npm test`（0 测试基线通过）。

## 阶段 1：核心行为（RED → GREEN → REFACTOR → commit）

### 任务 1：token 存储与 setCsrfToken
- 文件路径：`tests/token-store.test.ts`、`src/index.ts`
- 要做的：先写测试——`setCsrfToken('abc')` 后 `getToken()` 返回 `'abc'`；传入非字符串/空串抛 `TypeError`；在插件创建前调用 `setCsrfToken` 时插件初始 token 生效。
- 验证：`npm test tests/token-store.test.ts` 先 RED（导出不存在），实现后 GREEN；提交 `test(1): token store`。

### 任务 2：请求拦截器注入与豁免
- 文件路径：`tests/request-interceptor.test.ts`、`src/index.ts`
- 要做的：写测试——持有 token 时业务请求带 `X-CSRF-Token`；`csrfTokenApi` 自身请求不带该头；调用方已设置该头时不覆盖；自定义 `tokenHeader` 生效。
- 验证：`npm test tests/request-interceptor.test.ts` 先 RED，最小实现后 GREEN；提交 `test(2): request interceptor`。

### 任务 3：失效判定、token 拉取、点路径提取与 single-flight
- 文件路径：`tests/token-fetch.test.ts`、`src/index.ts`
- 要做的：写测试——仅当 status 与 message 同时匹配时以 GET 请求 `csrfTokenApi`；`tokenPath` 支持 `a.b.x` 与 `a.0.x`；默认 `token`；并发 3 个失效请求只触发 1 次 token 拉取；token 缺失/非字符串时视为刷新失败。
- 验证：`npm test tests/token-fetch.test.ts` 先 RED，实现后 GREEN；提交 `test(3): csrf detection, token fetch, path extraction and single-flight`。

### 任务 4：失败请求重发与上下文保留
- 文件路径：`tests/retry.test.ts`、`src/index.ts`
- 要做的：写测试——`allowRetry=true` 时刷新并以新 token 重发原请求，保留 method/params/data/业务头；返回最终成功结果；非 CSRF 错误不刷新不重发。
- 验证：`npm test tests/retry.test.ts` 先 RED，实现后 GREEN；提交 `test(4): retry failed request with refreshed token`。

### 任务 5：allowRetry 与防死循环
- 文件路径：`tests/retry-guard.test.ts`、`src/index.ts`
- 要做的：写测试——`allowRetry=false` 时刷新 token 但不重发原请求，原错误被 reject；`maxRetries`（默认 1）阻止重复刷新重发；token API 自身失败不触发刷新循环。
- 验证：`npm test tests/retry-guard.test.ts` 先 RED，实现后 GREEN；提交 `test(5): retry guard`。

### 任务 6：生命周期与错误语义
- 文件路径：`tests/lifecycle.test.ts`、`src/index.ts`
- 要做的：写测试——刷新失败时以原始错误 reject，且后续请求可再次刷新；`eject()` 后不再注入/拦截；同一 axios 实例重复安装先卸载旧拦截器；`setCsrfToken` 更新已创建实例的 token。
- 验证：`npm test tests/lifecycle.test.ts` 先 RED，实现后 GREEN；提交 `test(6): lifecycle`。

## 阶段 1.5：代码评审驱动的迭代（RED → GREEN → REFACTOR → commit）

### 任务 7：低版本 axios 兼容（Critical）
- 文件路径：`tests/compatibility.test.ts`、`src/index.ts`
- 要做的：模拟 axios 1.7.x `mergeConfig` 丢弃 Symbol 键；验证重试计数不丢失、不无限重发；将元数据键改为可枚举字符串键 `__csrfRetryCount` / `__csrfSkip`。
- 验证：`npm test tests/compatibility.test.ts` 先 RED（触发 Infinite retry detected），修复后全绿；提交 `test(7)`。

### 任务 8：URL 归一化、入口配置校验与 headers 克隆（Major）
- 文件路径：`tests/iteration-hardening.test.ts`、`src/index.ts`
- 要做的：写测试——token API 带 query / baseURL 组合仍豁免；非法配置抛错；重发克隆 headers 不污染 `error.config.headers`；实现 `normalizeUrl` / `isTokenApiRequest` / `validateOptions` / `applyHeader`。
- 验证：`npm test tests/iteration-hardening.test.ts` 先 RED，实现后全绿；提交 `test(8)`。

### 任务 9：在途卸载与并发失败语义（Major/Minor）
- 文件路径：`tests/iteration-lifecycle.test.ts`、`src/index.ts`
- 要做的：写测试——`eject()` 后忽略在途刷新结果；并发刷新失败共享一次拉取且后续可恢复；`allowRetry=false` 刷新失败原错误 reject；message 匹配但 status 不符不刷新。
- 验证：`npm test tests/iteration-lifecycle.test.ts` 先 RED，实现后全绿；提交 `test(9)`。

### 任务 9.5：终审 Minor 修订
- 文件路径：`tests/iteration-final.test.ts`、`src/index.ts`、`docs/DESIGN.md`
- 要做的：`allowRetry=false` 且 `maxRetries=0` 时仍刷新 token；校验 `options.axios` 抛 `TypeError`；并发失败断言原始错误身份；补齐 `getToken()` API 契约。
- 验证：`npm test tests/iteration-final.test.ts` 先 RED，修复后 `npm run verify` 全绿；提交 `test(10)`。

### 任务 10.5：类型安全迭代（禁用 `as` 强行断言）
- 文件路径：`eslint.config.mjs`、`package.json`、`src/index.ts`、`tests/*.test.ts`、`AGENTS.md`
- 要做的：启用 `@typescript-eslint/consistent-type-assertions: ['error', { assertionStyle: 'never' }]` 并接入 `verify`；先跑 `npm run lint` 确认 RED（19 处断言报错）；用 `isRecord` / `isAxiosError` / `in` 窄化 / `asserts` / 显式类型标注替代 `src/` 全部 9 处，用 `withoutSymbolKeys` / `Partial<CsrfPluginOptions>` / `@ts-expect-error` 替代 `tests/` 全部 10 处；同步开发规则。
- 验证：`npm run verify`（typecheck + lint + test + build）全绿，`grep -rnE '\bas\b' src tests` 无输出；提交 `refactor(types): forbid type assertions and replace with type guards`。

### 任务 11：可读性与规则沉淀（用户补充）
- 文件路径：`src/index.ts`、`AGENTS.md`、`docs/DESIGN.md`
- 要做的：补充文件头流程说明、导出接口/函数 JSDoc 与关键逻辑「为什么」注释；在 `AGENTS.md` 新增 §2.2 代码注释规则与 §2.3 规则沉淀机制。
- 验证：`npm run verify` 全绿，行为不变；提交 `docs: add readability comments and rule accumulation policy`。

### 任务 12：Git 提交备注中英双语规范（用户补充）
- 文件路径：`AGENTS.md`、`docs/DESIGN.md`
- 要做的：在 `AGENTS.md` 新增 §2.4，规定 `<type>(<scope>): <English summary> | <中文摘要>` 与示例，明确不改写已推送历史；同步 §8 评审核对项与 `docs/DESIGN.md`。
- 验证：本次提交即按新规范书写；提交 `docs: add Chinese commit message convention | 补充中文提交备注规范`。

## 阶段 2：文档、评审与收尾

### 任务 10：参与人文档与构建校验
- 文件路径：`AGENTS.md`、`README.md`
- 要做的：编写供 AI agent 阅读的 `AGENTS.md`（API 契约、不变量、TDD 纪律、命令、迭代规范）与面向人的 `README.md`，随评审结论同步更新。
- 验证：`npm run verify`（typecheck + lint + test + build）全绿。

### 任务 11：两段式代码评审与分支收尾
- 要做的：按 `docs/DESIGN.md` 与 `docs/PLAN.md` 逐条做规格符合度评审 + 代码质量评审；修复 Critical/Major 问题；`dev/csrf-plugin` 合并回 `main` 并推送到 GitHub。
- 验证：`npm run verify` 全绿、`git status` 干净、`git log` 含完整 RED-GREEN 提交链。
