# DEC-02：全面禁用 `as` / `<T>` 类型断言

- 状态：Accepted
- 关联需求：`FR-13`（入口校验依赖运行时类型守卫）
- 守护测试：`npm run lint` + 全量测试
- 代码锚点：`eslint.config.mjs`、`src/index.ts`

## 背景

初版使用大量 `as never` / `as CsrfRequestConfig` 绕过 axios 类型与 unknown 窄化，可读性差且容易掩盖真实的运行时类型错误。

## 决策

在 `eslint.config.mjs` 启用 `@typescript-eslint/consistent-type-assertions: ['error', { assertionStyle: 'never' }]` 并接入 `npm run verify`，`src/` 与 `tests/` 全面禁用 `as` / `<T>`。替代手段按优先级：类型守卫（`isRecord`、`isAxiosError`、`asserts`）、`in` 窄化、泛型与显式类型标注、`satisfies`、先判空再使用。

仅负向运行时入参校验测试允许带说明的 `// @ts-expect-error <原因>`，且不得使用 `as never`。

## 备选方案与否决理由

| 备选 | 否决理由 |
|---|---|
| 仅靠 code review 约束 | 无强制力，后续迭代必然回潮 |
| 使用 `unknown` + 局部 `as` | 仍保留断言口子，无法防止滥用 |

## 后果

- 正面：类型推导与运行时校验保持一致，IDE 提示更准确，生成的 `.d.ts` 语义不变。
- 代价：处理任意响应数据需多写守卫函数；测试用例构造非法入参需 `@ts-expect-error`。

## 禁止回退提示

**禁止**放宽或注释掉该 ESLint 规则，也禁止用 `eslint-disable` 局部绕过（新增例外需修订本 ADR 并经用户确认）。
