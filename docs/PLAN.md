# 实施计划（TDD / 每任务 2-5 分钟）

> **纪律**：每个任务必须先写失败测试并亲眼看到 RED，再写最小实现转 GREEN，重构后仍 GREEN，然后提交。
> 测试前写出的业务代码一律删除，从测试重新推导实现。
> **SDD 约束**：任务编号 `T01`…`T19` 稳定不复用；每个功能任务标注对应的 `FR-xx` / `DEC-xx`（见 [SPEC.md](./SPEC.md)），
> 规则与工程基线类任务注明「规则类」；代码改造前按 `AGENTS.md` §2.5 完成需求溯源。

## 阶段 0：工程基线

### T00：脚手架与依赖
- 文件路径：`package.json`、`tsconfig.json`、`vitest.config.ts`、`tsup.config.ts`、`.gitignore`
- 要做的：配置 TypeScript strict、Vitest、tsup 双格式构建、axios peerDependency。
- 验证：`npm install && npm run typecheck && npm test`（0 测试基线通过）。

## 阶段 1：核心行为（RED → GREEN → REFACTOR → commit）

### T01：token 存储与 setCsrfToken `[FR-14]`
- 文件路径：`tests/token-store.test.ts`、`src/index.ts`
- 要做的：先写测试——`setCsrfToken('abc')` 后 `getToken()` 返回 `'abc'`；传入非字符串/空串抛 `TypeError`；在插件创建前调用 `setCsrfToken` 时插件初始 token 生效。
- 验证：`npm test tests/token-store.test.ts` 先 RED（导出不存在），实现后 GREEN；提交 `test(1): token store`。

### T02：请求拦截器注入与豁免 `[FR-01][FR-02]`
- 文件路径：`tests/request-interceptor.test.ts`、`src/index.ts`
- 要做的：写测试——持有 token 时业务请求带 `X-CSRF-Token`；`csrfTokenApi` 自身请求不带该头；调用方已设置该头时不覆盖；自定义 `tokenHeader` 生效。
- 验证：`npm test tests/request-interceptor.test.ts` 先 RED，最小实现后 GREEN；提交 `test(2): request interceptor`。

### T03：失效判定、token 拉取、点路径提取与 single-flight `[FR-03][FR-04][FR-05][FR-06][DEC-06][DEC-09]`
- 文件路径：`tests/token-fetch.test.ts`、`src/index.ts`
- 要做的：写测试——仅当 status 与 message 同时匹配时以 GET 请求 `csrfTokenApi`；`tokenPath` 支持 `a.b.x` 与 `a.0.x`；默认 `token`；并发 3 个失效请求只触发 1 次 token 拉取；token 缺失/非字符串时视为刷新失败。
- 验证：`npm test tests/token-fetch.test.ts` 先 RED，实现后 GREEN；提交 `test(3): csrf detection, token fetch, path extraction and single-flight`。

### T04：失败请求重发与上下文保留 `[FR-07]`
- 文件路径：`tests/retry.test.ts`、`src/index.ts`
- 要做的：写测试——`allowRetry=true` 时刷新并以新 token 重发原请求，保留 method/params/data/业务头；返回最终成功结果；非 CSRF 错误不刷新不重发。
- 验证：`npm test tests/retry.test.ts` 先 RED，实现后 GREEN；提交 `test(4): retry failed request with refreshed token`。

### T05：allowRetry 与防死循环 `[FR-07][FR-08][DEC-03][DEC-07]`
- 文件路径：`tests/retry-guard.test.ts`、`src/index.ts`
- 要做的：写测试——`allowRetry=false` 时刷新 token 但不重发原请求，原错误被 reject；`maxRetries`（默认 1）阻止重复刷新重发；token API 自身失败不触发刷新循环。
- 验证：`npm test tests/retry-guard.test.ts` 先 RED，实现后 GREEN；提交 `test(5): retry guard`。

### T06：生命周期与错误语义 `[FR-09][FR-10][DEC-08]`
- 文件路径：`tests/lifecycle.test.ts`、`src/index.ts`
- 要做的：写测试——刷新失败时以原始错误 reject，且后续请求可再次刷新；`eject()` 后不再注入/拦截；同一 axios 实例重复安装先卸载旧拦截器；`setCsrfToken` 更新已创建实例的 token。
- 验证：`npm test tests/lifecycle.test.ts` 先 RED，实现后 GREEN；提交 `test(6): lifecycle`。

## 阶段 1.5：代码评审驱动的迭代（RED → GREEN → REFACTOR → commit）

### T07：低版本 axios 兼容（Critical）`[FR-07][DEC-01]`
- 文件路径：`tests/compatibility.test.ts`、`src/index.ts`
- 要做的：模拟 axios 1.7.x `mergeConfig` 丢弃 Symbol 键；验证重试计数不丢失、不无限重发；将元数据键改为可枚举字符串键 `__csrfRetryCount` / `__csrfSkip`。
- 验证：`npm test tests/compatibility.test.ts` 先 RED（触发 Infinite retry detected），修复后全绿；提交 `test(7)`。

### T08：URL 归一化、入口配置校验与 headers 克隆（Major）`[FR-11][FR-12][FR-13][DEC-04]`
- 文件路径：`tests/iteration-hardening.test.ts`、`src/index.ts`
- 要做的：写测试——token API 带 query / baseURL 组合仍豁免；非法配置抛错；重发克隆 headers 不污染 `error.config.headers`；实现 `normalizeUrl` / `isTokenApiRequest` / `validateOptions` / `applyHeader`。
- 验证：`npm test tests/iteration-hardening.test.ts` 先 RED，实现后全绿；提交 `test(8)`。

### T09：在途卸载与并发失败语义（Major/Minor）`[FR-05][FR-06][FR-08][FR-10][DEC-05]`
- 文件路径：`tests/iteration-lifecycle.test.ts`、`src/index.ts`
- 要做的：写测试——`eject()` 后忽略在途刷新结果；并发刷新失败共享一次拉取且后续可恢复；`allowRetry=false` 刷新失败原错误 reject；message 匹配但 status 不符不刷新。
- 验证：`npm test tests/iteration-lifecycle.test.ts` 先 RED，实现后全绿；提交 `test(9)`。

### T10：终审 Minor 修订 `[FR-08][FR-13][DEC-07][DEC-08]`
- 文件路径：`tests/iteration-final.test.ts`、`src/index.ts`、`docs/DESIGN.md`
- 要做的：`allowRetry=false` 且 `maxRetries=0` 时仍刷新 token；校验 `options.axios` 抛 `TypeError`；并发失败断言原始错误身份；补齐 `getToken()` API 契约。
- 验证：`npm test tests/iteration-final.test.ts` 先 RED，修复后 `npm run verify` 全绿；提交 `test(10)`。

### T11：类型安全迭代（禁用 `as` 强行断言）`[DEC-02]`
- 文件路径：`eslint.config.mjs`、`package.json`、`src/index.ts`、`tests/*.test.ts`、`AGENTS.md`
- 要做的：启用 `@typescript-eslint/consistent-type-assertions: ['error', { assertionStyle: 'never' }]` 并接入 `verify`；先跑 `npm run lint` 确认 RED（19 处断言报错）；用 `isRecord` / `isAxiosError` / `in` 窄化 / `asserts` / 显式类型标注替代 `src/` 全部 9 处，用 `withoutSymbolKeys` / `Partial<CsrfPluginOptions>` / `@ts-expect-error` 替代 `tests/` 全部 10 处；同步开发规则。
- 验证：`npm run verify`（typecheck + lint + test + build + trace）全绿，`grep -rnE '\bas\b' src tests` 无输出；提交 `refactor(types): forbid type assertions and replace with type guards`。

### T12：可读性与规则沉淀（用户补充；规则类）
- 文件路径：`src/index.ts`、`AGENTS.md`、`docs/DESIGN.md`
- 要做的：补充文件头流程说明、导出接口/函数 JSDoc 与关键逻辑「为什么」注释；在 `AGENTS.md` 新增 §2.2 代码注释规则与 §2.3 规则沉淀机制。
- 验证：`npm run verify` 全绿，行为不变；提交 `docs: add readability comments and rule accumulation policy`。

### T13：Git 提交备注中英双语规范（用户补充；规则类）
- 文件路径：`AGENTS.md`、`docs/DESIGN.md`
- 要做的：在 `AGENTS.md` 新增 §2.4，规定 `<type>(<scope>): <English summary> | <中文摘要>` 与示例，明确不改写已推送历史；同步 §8 评审核对项与 `docs/DESIGN.md`。
- 验证：本次提交即按新规范书写；提交 `docs: add Chinese commit message convention | 补充中文提交备注规范`。

## 阶段 2：文档、评审与收尾

### T14：参与人文档与构建校验（规则类）
- 文件路径：`AGENTS.md`、`README.md`
- 要做的：编写供 AI agent 阅读的 `AGENTS.md`（API 契约、不变量、TDD 纪律、命令、迭代规范）与面向人的 `README.md`，随评审结论同步更新。
- 验证：`npm run verify`（typecheck + lint + test + build + trace）全绿。

### T15：三段式代码评审与分支收尾 `[FR-01][FR-14][DEC-01][DEC-09]`
- 要做的：按 `docs/SPEC.md` 与 `docs/TRACEABILITY.md` 做规格符合度评审、按 `docs/ADR/` 做决策守护评审、再做代码质量评审；修复 Critical/Major 问题；`dev/csrf-plugin` 合并回 `main` 并推送到 GitHub。
- 验证：`npm run verify` 全绿、`git status` 干净、`git log` 含完整 RED-GREEN 提交链。

## 阶段 3：SDD 追溯体系（确保迭代有据可依；T16–T19 已完成）

### T16：抽取 SPEC 稳定 ID 与修正计划编号
- 文件路径：`docs/SPEC.md`、`docs/DESIGN.md`、`docs/PLAN.md`
- 要做的：将行为规约升级为 `FR-01`…`FR-14`、非目标 `OUT-01`…`OUT-04`、决策索引 `DEC-01`…`DEC-09`；修正计划重复编号并绑定 ID。
- 验证：所有 FR/OUT/DEC 编号连续且仅定义一次；提交 `docs(sdd): extract stable spec ids and fix plan numbering | 抽取稳定规格编号并修正计划编号`。

### T17：建立 ADR 决策记录与代码溯源锚点
- 文件路径：`docs/ADR/DEC-01.md`…`DEC-09.md`、`src/index.ts`
- 要做的：为每项专门写法记录背景/决策/备选/后果/守护测试/禁止回退提示；在源码对应位置补 `@spec` / `@decision` / `@guard` 锚点注释。
- 验证：`npm run verify` 全绿，锚点与 SPEC 定义一致；提交 `docs(sdd): add ADRs and code traceability anchors | 补充架构决策记录与代码溯源锚点`。

### T18：追溯矩阵与自动化校验（TDD）
- 文件路径：`docs/TRACEABILITY.md`、`scripts/check-traceability.mjs`、`tests/sdd-traceability.test.ts`、`package.json`
- 要做的：先写校验脚本的失败测试（非法 ID、孤儿锚点、FR 缺测试、用例缺 ID）确认 RED；再实现脚本并接入 `npm run verify`；建立双向矩阵。
- 验证：`npm test tests/sdd-traceability.test.ts` 先 RED，GREEN 后 `npm run verify` 全绿；提交 `test(16): enforce sdd traceability | 新增规格追溯自动校验`。

### T19：SDD 变更门禁与开发规则同步
- 文件路径：`AGENTS.md`、`docs/DESIGN.md`、`docs/PLAN.md`、`README.md`
- 要做的：新增 §2.5「SDD 变更门禁」、§2.4 提交备注带 `[FR-xx][DEC-xx]`、§2.2 锚点注释要求、§8 三段式评审，并同步其余文档。
- 验证：`npm run verify` 全绿；提交 `docs(sdd): add spec-driven change gate and rule alignment | 补充规格驱动变更门禁并同步开发规则`。

### T20：SDD 门禁防绕过与锚点对齐（评审驱动）`[FR-07][DEC-01][DEC-05][DEC-09]`
- 文件路径：`scripts/check-traceability.mjs`、`tests/sdd-traceability.test.ts`、`src/index.ts`、`docs/PLAN.md`
- 要做的：先写测试暴露五个绕过口（伪锚点、无 `it` 假覆盖、矩阵幽灵测试引用、`@guard` 路径穿越、SPEC 守护测试漂移）确认 RED；再收紧注释行锚点提取、真实 `it` 用例与文件存在性校验、SPEC/ADR/源码守护测试对齐；补齐 `DEC-05` 与 `DEC-09` 缺失的 `@guard`；修正文档漂移。
- 验证：`npm test tests/sdd-traceability.test.ts` 先 RED（5 项失败），修复后 15/15 GREEN 且 `npm run verify` 全绿；提交 `test(20): harden sdd traceability gate | 加固 SDD 追溯门禁防绕过`。

### T21：内置项目级工程技能与头脑风暴默认策略（用户补充；规则类）
- 文件路径：`.workbuddy/skills/superpowers/`、`AGENTS.md` §2.6、`README.md`
- 要做的：将 superpowers 方法论技能复制为项目级技能随仓库分发（不含本机安装元数据）；在 `AGENTS.md` 新增 §2.6 引用说明，明确「新增需求默认先头脑风暴、用户可一句话跳过；明确规格的小改动直接走 TDD」。
- 验证：`npm run verify` 全绿；提交 `chore(sdd): bundle project-level superpowers skill | 内置项目级工程方法论技能并明确头脑风暴默认策略`。
