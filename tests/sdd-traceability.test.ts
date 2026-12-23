// SDD 循环 16：追溯校验脚本的 RED-GREEN 守护；校验规则本身即 SDD 门禁的自动化实现
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkTraceability } from '../scripts/check-traceability.mjs';

const dirs: string[] = [];

function write(root: string, relative: string, content: string): void {
  const full = join(root, relative);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content, 'utf8');
}

/** 构造一个满足全部追溯规则的最小项目夹具 */
function makeFixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'sdd-trace-'));
  dirs.push(root);
  write(root, 'docs/SPEC.md', [
    '| `FR-01` | 需求一 | 验收一 |',
    '| `DEC-01` | 决策一 | `tests/sample.test.ts` |',
  ].join('\n'));
  write(root, 'docs/TRACEABILITY.md', [
    '| `FR-01` | 需求一 | `tests/sample.test.ts` | `src/index.ts` |',
    '| `DEC-01` | 决策一 | `tests/sample.test.ts` | `src/index.ts` |',
  ].join('\n'));
  write(root, 'docs/ADR/DEC-01.md', '# DEC-01：决策一\n');
  write(root, 'src/index.ts', [
    '/**',
    ' * @spec FR-01',
    ' * @decision DEC-01',
    ' * @guard tests/sample.test.ts',
    ' */',
    'export const value = 1;',
  ].join('\n'));
  write(root, 'tests/sample.test.ts', '// @spec FR-01\nit("FR-01 | demo", () => {});\nexport {};\n');
  return root;
}

afterEach(() => {
  while (dirs.length > 0) {
    const dir = dirs.pop();
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
});

describe('T18 / SDD 追溯自动校验 [FR-01..FR-14][DEC-01..DEC-09]', () => {
  it('合法夹具通过全部校验', () => {
    expect(checkTraceability(makeFixture())).toEqual({ ok: true, errors: [] });
  });

  it('拒绝未定义的 @spec 编号', () => {
    const root = makeFixture();
    write(root, 'src/index.ts', '/** @spec FR-99 */\nexport const value = 1;\n');
    const result = checkTraceability(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('FR-99'))).toBe(true);
  });

  it('拒绝 FR 缺少源码锚点', () => {
    const root = makeFixture();
    write(root, 'docs/SPEC.md', [
      '| `FR-01` | 需求一 | 验收一 |',
      '| `FR-02` | 需求二 | 验收二 |',
      '| `DEC-01` | 决策一 | `tests/sample.test.ts` |',
    ].join('\n'));
    write(root, 'docs/TRACEABILITY.md', [
      '| `FR-01` | 需求一 | `tests/sample.test.ts` | `src/index.ts` |',
      '| `FR-02` | 需求二 | `tests/sample.test.ts` | `src/index.ts` |',
      '| `DEC-01` | 决策一 | `tests/sample.test.ts` | `src/index.ts` |',
    ].join('\n'));
    const result = checkTraceability(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('FR-02') && e.includes('src'))).toBe(true);
  });

  it('拒绝 FR 缺少测试覆盖', () => {
    const root = makeFixture();
    write(root, 'tests/sample.test.ts', 'it("demo", () => {});\nexport {};\n');
    const result = checkTraceability(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('FR-01') && e.includes('测试'))).toBe(true);
  });

  it('拒绝 @guard 指向不存在的测试文件', () => {
    const root = makeFixture();
    write(root, 'src/index.ts', [
      '/**',
      ' * @spec FR-01',
      ' * @decision DEC-01',
      ' * @guard tests/missing.test.ts',
      ' */',
      'export const value = 1;',
    ].join('\n'));
    const result = checkTraceability(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('tests/missing.test.ts'))).toBe(true);
  });

  it('拒绝追溯矩阵缺少需求行', () => {
    const root = makeFixture();
    write(root, 'docs/TRACEABILITY.md', '| `DEC-01` | 决策一 | `tests/sample.test.ts` | `src/index.ts` |\n');
    const result = checkTraceability(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('FR-01') && e.includes('TRACEABILITY'))).toBe(true);
  });

  it('拒绝 ADR 文件缺失', () => {
    const root = makeFixture();
    rmSync(join(root, 'docs/ADR/DEC-01.md'));
    const result = checkTraceability(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('DEC-01') && e.includes('ADR'))).toBe(true);
  });

  it('拒绝 SPEC 中重复定义同一编号', () => {
    const root = makeFixture();
    write(root, 'docs/SPEC.md', [
      '| `FR-01` | 需求一 | 验收一 |',
      '| `FR-01` | 重复需求 | 验收 |',
      '| `DEC-01` | 决策一 | `tests/sample.test.ts` |',
    ].join('\n'));
    const result = checkTraceability(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('FR-01') && e.includes('重复'))).toBe(true);
  });

  it('忽略测试代码中作为字符串出现的伪 @spec 锚点', () => {
    const root = makeFixture();
    write(root, 'tests/sample.test.ts', '// @spec FR-01\nit("FR-01 | demo", () => {});\nconst s = "/** @spec FR-99 */";\nexport {};\n');
    expect(checkTraceability(root)).toEqual({ ok: true, errors: [] });
  });

  it('拒绝仅有 @spec 注释但无 it 用例的测试文件', () => {
    const root = makeFixture();
    write(root, 'tests/sample.test.ts', '// @spec FR-01\nexport {};\n');
    const result = checkTraceability(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('FR-01') && e.includes('it'))).toBe(true);
  });

  it('拒绝追溯矩阵引用不存在的测试文件', () => {
    const root = makeFixture();
    write(root, 'docs/TRACEABILITY.md', [
      '| `FR-01` | 需求一 | `tests/ghost.test.ts` | `src/index.ts` |',
      '| `DEC-01` | 决策一 | `tests/sample.test.ts` | `src/index.ts` |',
    ].join('\n'));
    const result = checkTraceability(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('tests/ghost.test.ts'))).toBe(true);
  });

  it('忽略源码中作为字符串出现的伪 @spec 锚点', () => {
    const root = makeFixture();
    write(root, 'src/index.ts', [
      '/**',
      ' * @spec FR-01',
      ' * @decision DEC-01',
      ' * @guard tests/sample.test.ts',
      ' */',
      'const s = "/** @spec FR-99 */";',
      'export const value = s;',
    ].join('\n'));
    expect(checkTraceability(root)).toEqual({ ok: true, errors: [] });
  });

  it('拒绝 @guard 中带路径穿越的测试路径', () => {
    const root = makeFixture();
    write(root, 'src/index.ts', [
      '/**',
      ' * @spec FR-01',
      ' * @decision DEC-01',
      ' * @guard tests/../src/index.ts',
      ' */',
      'export const value = 1;',
    ].join('\n'));
    const result = checkTraceability(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('..'))).toBe(true);
  });

  it('拒绝 SPEC 守护测试未在 ADR 或源码锚点中体现', () => {
    const root = makeFixture();
    write(root, 'docs/SPEC.md', [
      '| `FR-01` | 需求一 | 验收一 |',
      '| `DEC-01` | 决策一 | `tests/missing-guard.test.ts` |',
    ].join('\n'));
    const result = checkTraceability(root);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('DEC-01') && e.includes('tests/missing-guard.test.ts'))).toBe(true);
  });

  it('本仓库自身满足全部追溯规则', () => {
    expect(checkTraceability(resolve(process.cwd()))).toEqual({ ok: true, errors: [] });
  });
});
