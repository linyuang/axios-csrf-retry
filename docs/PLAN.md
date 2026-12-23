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

### 任务 3：token 拉取、点路径提取与 single-flight
- 文件路径：`tests/token-fetch.test.ts`、`src/index.ts`
- 要做的：写测试——CSRF 失效后以 GET 请求 `csrfTokenApi`；`tokenPath` 支持 `a.b.x` 与 `a.0.x`；默认 `token`；并发 3 个失效请求只触发 1 次 token 拉取；token 缺失/非字符串时视为刷新失败。
- 验证：`npm test tests/token-fetch.test.ts` 先 RED，实现后 GREEN；提交 `test(3): token fetch`。

### 任务 4：CSRF 失效判定与失败请求重发
- 文件路径：`tests/retry.test.ts`、`src/index.ts`
- 要做的：写测试——仅当 status 与 message 同时匹配时刷新并重发；重发携带新 token；业务请求结果正常返回；非匹配错误不刷新不重发。
- 验证：`npm test tests/retry.test.ts` 先 RED，实现后 GREEN；提交 `test(4): retry`。

### 任务 5：allowRetry 与防死循环
- 文件路径：`tests/retry-guard.test.ts`、`src/index.ts`
- 要做的：写测试——`allowRetry=false` 时刷新 token 但不重发原请求，原错误被 reject；`maxRetries`（默认 1）阻止重复刷新重发；token API 自身失败不触发刷新循环。
- 验证：`npm test tests/retry-guard.test.ts` 先 RED，实现后 GREEN；提交 `test(5): retry guard`。

### 任务 6：生命周期与错误语义
- 文件路径：`tests/lifecycle.test.ts`、`src/index.ts`
- 要做的：写测试——刷新失败时以原始错误 reject，且后续请求可再次刷新；`eject()` 后不再注入/拦截；同一 axios 实例重复安装先卸载旧拦截器；`setCsrfToken` 更新已创建实例的 token。
- 验证：`npm test tests/lifecycle.test.ts` 先 RED，实现后 GREEN；提交 `test(6): lifecycle`。

## 阶段 2：文档、评审与收尾

### 任务 7：参与人文档与构建校验
- 文件路径：`AGENTS.md`、`README.md`
- 要做的：编写供 AI agent 阅读的 `AGENTS.md`（API 契约、不变量、TDD 纪律、命令、迭代规范）与面向人的 `README.md`。
- 验证：`npm run verify`（typecheck + test + build）全绿。

### 任务 8：两段式代码评审与分支收尾
- 要做的：按 `docs/DESIGN.md` 与 `docs/PLAN.md` 逐条做规格符合度评审 + 代码质量评审；修复 Critical 问题；`dev/csrf-plugin` 合并回 `main` 并推送到 GitHub。
- 验证：`npm run verify` 全绿、`git status` 干净、`git log` 含完整 RED-GREEN 提交链。
