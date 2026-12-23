# AGENTS.md — 给参与本项目 AI Agent 的阅读与协作规范

> 本文件是项目入口契约。任何 AI Agent 在修改本仓库代码前，必须先完整阅读本文件、
> `docs/DESIGN.md`（立意与规格）与 `docs/PLAN.md`（实施计划）。

## 1. 项目定位

`axios-csrf-retry` 是一个 TypeScript 实现的 axios 插件，利用 axios 请求/响应拦截器完成：

- CSRF token 的按需拉取与请求头注入；
- CSRF 校验失效后的 token 刷新与失败请求重发；
- 应用启动阶段直接设置 token，跳过首次探测请求。

远端仓库：`https://github.com/linyuang/axios-csrf-retry`
工作分支：`dev/csrf-plugin`（开发）→ `main`（稳定）。

## 2. 必须遵守的工作流（TDD 铁律）

1. **先立项，后写代码**：需求变更先更新 `docs/DESIGN.md` 与 `docs/PLAN.md`。
2. **RED → GREEN → REFACTOR → Commit**，一个循环只解决一个行为：
   - 先写描述期望行为的测试，运行 `npm test` 确认**失败原因是功能尚未实现**；
   - 再写最少代码让测试转绿，不提前实现未测特性；
   - 在测试保护下重构，重构后必须仍全绿；
   - 每个循环独立提交，提交信息采用中英双语格式（见 §2.4）。
3. **测试前写出的业务代码一律删除**，从测试重新推导实现。
4. **禁止**：先实现后补测试、只凑覆盖率的空测试、跳过 RED 直接提交、隐瞒失败。
5. 提交前必须执行 `npm run verify`（`typecheck` + `lint` + `test` + `build`）。
6. **禁止类型强行断言**：`eslint.config.mjs` 已启用 `@typescript-eslint/consistent-type-assertions: ['error', { assertionStyle: 'never' }]`，全面禁用 `as` 与 `<T>` 断言；详见 §2.1。
7. **代码必须补充注释**：方便人为阅读理解，规则详见 §2.2。
8. **用户纠正自动沉淀为开发规则**：见 §2.3，每次收到可泛化的纠正/补充都必须更新本文件。
9. **提交备注必须含中文版**：见 §2.4，采用中英双语提交信息，方便国内开发者阅读。

### 2.1 类型安全规则（强制）

- **禁止** `as T`、`as unknown as T`、`<T>value` 等任何强制类型断言；禁止在配置里放宽该 ESLint 规则。
- 允许的替代手段（按优先级）：
  1. 类型守卫：`isRecord(value): value is Record<string, unknown>`、`isAxiosError<unknown>(error)`、`asserts value is string`；
  2. `in` 窄化：对可选元数据键用 `KEY in config && config[KEY] === true` 缩小为 `unknown` 后再做运行时校验；
  3. 泛型与显式类型标注：`reduce<unknown>`、`const config: AxiosRequestConfig & Record<typeof SKIP_KEY, boolean> = {...}`；
  4. `satisfies`：校验字面量符合类型而不改变推断类型；
  5. 先判空/判类型再使用（如 `if (token === null) return ...`），不要用 `as string` 消除 `null`。
- 仅测试「运行时非法入参校验」时，允许带说明的 `// @ts-expect-error <原因>`，不得使用 `as never`。

### 2.2 代码注释规则（强制）

- **源码文件头**：说明模块职责、主流程与设计约束（如 `src/index.ts` 的拦截器流程、错误语义、禁断言约束）。
- **导出 API**：接口字段与导出函数使用 JSDoc，写清语义、默认值、边界条件与失败行为。
- **关键逻辑行内注释**：解释「为什么这样实现」，重点覆盖兼容性决策、并发/single-flight、防死循环、错误透传、请求头克隆等非显然逻辑。
- **注释语言**：与项目文档一致，使用简体中文；术语、类型名、配置项保留原文。
- **禁止**：逐行复述代码、无信息量注释、与实现不一致的过时注释。修改逻辑时必须同步修正相关注释。

### 2.3 规则沉淀机制（强制）

- 用户后续提出的每一点纠正与补充，只要能抽象为通用开发规则，必须**总结并写入本文件**（§2 或对应章节），并按需同步 `docs/DESIGN.md`、`docs/PLAN.md`、`README.md`。
- 规则更新与代码修改一并提交；回复中简要说明沉淀了哪条规则。
- 评审与迭代时也需核对新规则是否被遵守，避免规则只停留在文档中。

### 2.4 Git 提交备注规范（强制）

- **格式**：`<type>(<scope>): <English summary> | <中文摘要>`
  - 保留 Conventional Commits 英文前缀（`feat` / `fix` / `test` / `refactor` / `docs` / `chore` / `merge`），兼容工具链与历史检索；
  - `|` 后必须附简体中文摘要，方便国内开发者阅读；中英文摘要语义须一致。
- **示例**：
  - `test(11): guard csrf error detection | 补充 CSRF 失效判定防呆逻辑`
  - `refactor(types): forbid type assertions and replace with type guards | 禁用类型断言并改用类型守卫`
  - `docs: add Chinese commit message convention | 补充中文提交备注规范`
- **正文（可选）**：复杂变更在空行后用中文说明动机、关键决策与影响范围。
- **历史策略**：已推送的公开仓库提交不改写历史、不 force push；新规则适用于此后所有提交。

## 3. 常用命令

| 命令 | 作用 |
|---|---|
| `npm install` | 安装依赖（axios 同时为 peerDependency 与 devDependency） |
| `npm test` | 运行 Vitest 全量测试（单次） |
| `npm test tests/retry.test.ts` | 运行单个 TDD 循环测试 |
| `npm run typecheck` | TypeScript strict 类型检查 |
| `npm run lint` | ESLint 检查（含禁止 `as` 断言规则） |
| `npm run build` | tsup 构建 ESM / CJS / `.d.ts` |
| `npm run verify` | 提交前总校验（typecheck + lint + test + build） |

## 4. 目录约定

```
src/index.ts                # 全部运行时实现（单文件，避免过早抽象）
tests/*.test.ts             # 一个 TDD 循环对应一个测试文件
tests/helpers.ts            # 内存适配器与断言辅助
eslint.config.mjs           # ESLint 规则（禁用类型断言）
docs/DESIGN.md              # 立意、API 契约、行为规约、已知限制
docs/PLAN.md                # 可执行的 TDD 任务清单
AGENTS.md                   # 本文件
README.md                   # 面向人的使用说明
```

## 5. 公共 API 契约（不可随意破坏）

```ts
export interface CsrfPluginOptions {
  axios: AxiosInstance;       // axios 实例或 axios 本身
  csrfTokenApi: string;       // GET 地址
  csrfInvalidStatus: number;  // CSRF 失效状态码
  csrfInvalidMessage: string; // CSRF 失效 message（子串匹配）
  allowRetry: boolean;        // 是否允许失败请求重发
  tokenPath?: string;         // 从 response.data 取值的点路径，默认 'token'
  tokenHeader?: string;       // 注入请求头名，默认 'X-CSRF-Token'
  maxRetries?: number;        // 单请求最大重发次数，默认 1
}

export interface CsrfPluginHandle {
  setToken(token: string): void;
  getToken(): string | null;
  eject(): void;
}

export function createCsrfPlugin(options: CsrfPluginOptions): CsrfPluginHandle;
export function setCsrfToken(token: string): void;
export function getToken(): string | null;
export default createCsrfPlugin;
```

## 6. 核心不变量（修改代码时逐条核对）

1. **token 接口豁免**：`csrfTokenApi` 自身的请求绝不注入 token、绝不触发失效刷新/重发；按
   `baseURL + url` 去 query/hash 归一化比较，兼容带查询参数、绝对 URL 与 baseURL 组合。
2. **双条件判定**：只有 `status === csrfInvalidStatus` **AND** `data.message` 包含
   `csrfInvalidMessage` 才判定为 CSRF 失效；任一不满足则原样 reject。
3. **点路径提取**：`tokenPath` 按 `.` 分段在 `response.data` 上取值，数字段可作为数组下标；
   结果必须是非空字符串，否则视为刷新失败。
4. **single-flight**：并发失效请求共享同一个 token 刷新 Promise；刷新结束（成功或失败）后清空缓存。
5. **防死循环**：单请求重发次数受 `maxRetries`（默认 1）限制；计数通过可枚举字符串键
   `__csrfRetryCount` / `__csrfSkip` 传递，**禁止改回 Symbol**（axios 1.7.x 的 mergeConfig 会丢弃 Symbol）。
6. **`allowRetry=false` 语义**：仍刷新 token 供后续请求使用，但当前失败请求原样 reject。
7. **错误语义**：非 CSRF 错误、刷新失败、超出重试上限，一律以**原始错误** reject，不得包装掩盖。
8. **请求头语义**：首次注入不覆盖调用方显式设置的同名头；重发时克隆 headers 并以新 token 覆盖旧头，
   不得污染原始 `error.config.headers`。
9. **生命周期**：`eject()` 卸载两个拦截器、忽略在途刷新结果（不再重发）；对同一 axios 实例重复安装时先卸载旧实例。
10. **启动阶段设置**：`setCsrfToken(token)` 在创建插件前或后调用均生效，并同步到所有活跃实例。
11. **入口校验**：非法配置（空串、NaN/Infinity、负数或非整数 maxRetries、非布尔 allowRetry）必须抛错。
12. **配置校验范围**：`options.axios` 必须提供 `interceptors.request.use` 与 `interceptors.response.use`，否则抛 `TypeError`。
13. **测试要求**：每个循环先 RED 后 GREEN；`tests/compatibility.test.ts` 守护 Symbol 丢弃回归；错误断言优先用身份 `toBe`。

## 7. 测试约定

- 使用 `axios.create({ adapter })` 自定义内存适配器，**禁止真实网络请求**。
- 测试必须断言具体行为：请求次数、请求头、URL、method、返回数据、reject 的错误对象身份。
- 每个测试文件顶部声明对应的 TDD 循环编号与行为描述。
- 测试代码同样禁止 `as` 断言；测试非法入参时用带说明的 `@ts-expect-error`，验证真实错误时用 `isAxiosError` 等类型守卫。

## 8. 评审与迭代

- 每完成一个循环，对照 `docs/PLAN.md` 做两段式评审：① 规格符合度 ② 代码质量（可读性 / DRY / YAGNI）；提交前核对 §2 规则（含注释、禁断言、中英双语提交备注）。
- 评审问题按 Critical（阻断）/ Major / Minor 分级；Critical 必须修复后验证全绿才允许继续。
- 新增特性时先扩充 `docs/DESIGN.md` 与 `docs/PLAN.md`，再开新 TDD 循环，并同步更新本文件。
