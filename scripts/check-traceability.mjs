/**
 * SDD 追溯自动校验：确保 FR / DEC 规格、ADR、源码锚点、测试覆盖与双向矩阵一致。
 * 作为 npm run trace 与 npm run verify 的最后一道门禁，防止无据改动与专门写法被误改。
 *
 * 防绕过设计：
 *   - 只识别注释行中的 @spec / @decision / @guard 锚点，忽略代码字符串里的伪锚点；
 *   - 测试覆盖要求文件中确有 it() 用例，避免「仅加一行注释」的假绿；
 *   - 矩阵与 @guard 引用的测试文件必须真实存在，且禁止路径穿越；
 *   - SPEC 为每项 DEC 声明的守护测试必须在 src 锚点或 ADR 中可找到。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEF_RE = /^\|\s*`((?:FR|DEC|OUT)-\d+)`\s*\|/gm;
const MATRIX_RE = /^\|\s*`((?:FR|DEC)-\d+)`\s*\|([^\n]*)$/gm;
const SPEC_DEC_GUARD_RE = /^\|\s*`(DEC-\d+)`\s*\|([^\n]*)$/gm;
const ANCHOR_SPEC_RE = /@spec\s+(FR-\d+)/g;
const ANCHOR_DEC_RE = /@decision\s+(DEC-\d+)/g;
const ANCHOR_GUARD_RE = /@guard\s+(tests\/[\w./-]+\.ts)/g;
const TEST_CASE_RE = /\bit\(\s*['"`](FR-\d+)/g;
const IT_CALL_RE = /\bit\s*\(/g;
const MD_TEST_REF_RE = /(tests\/[\w./-]+\.ts)/g;

function walk(root, suffix, results = []) {
  if (!existsSync(root)) return results;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = join(root, entry.name);
    if (entry.isDirectory()) walk(full, suffix, results);
    else if (entry.name.endsWith(suffix)) results.push(full);
  }
  return results;
}

function read(root, path) {
  return readFileSync(join(root, path), 'utf8');
}

function collect(content, regex) {
  return [...content.matchAll(regex)].map((match) => match[1]);
}

function unique(items) {
  return [...new Set(items)];
}

function isCommentLine(line) {
  const trimmed = line.trim();
  return trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*');
}

/** 仅从注释行提取锚点，避免字符串字面量中的伪锚点被误认或绕过 */
function collectCommentAnchors(content, regex) {
  const found = [];
  for (const line of content.split(/\r?\n/)) {
    if (isCommentLine(line)) found.push(...collect(line, regex));
  }
  return found;
}

function isSafeTestRef(ref) {
  return !ref.includes('..') && !ref.startsWith('/');
}

/** 校验给定项目根目录的 SDD 追溯链，返回全部违规信息 */
export function checkTraceability(rootDir) {
  const root = resolve(rootDir);
  const errors = [];
  const specPath = 'docs/SPEC.md';
  const matrixPath = 'docs/TRACEABILITY.md';

  if (!existsSync(join(root, specPath))) {
    return { ok: false, errors: [`缺少 ${specPath}（SDD 唯一事实源）`] };
  }

  const spec = read(root, specPath);
  const defined = new Set();
  for (const id of collect(spec, DEF_RE)) {
    if (defined.has(id)) errors.push(`${specPath} 重复定义编号 ${id}`);
    defined.add(id);
  }
  const frIds = [...defined].filter((id) => id.startsWith('FR-'));
  const decIds = [...defined].filter((id) => id.startsWith('DEC-'));

  // 1. ADR 文件与 DEC 定义一一对应，并收集 ADR 中引用的守护测试
  const adrDir = join(root, 'docs/ADR');
  const adrFiles = existsSync(adrDir)
    ? readdirSync(adrDir).filter((name) => /^DEC-\d+\.md$/.test(name))
    : [];
  for (const dec of decIds) {
    if (!adrFiles.includes(`${dec}.md`)) errors.push(`${dec} 缺少 docs/ADR/${dec}.md`);
  }
  for (const file of adrFiles) {
    const id = file.replace(/\.md$/, '');
    if (!defined.has(id)) errors.push(`docs/ADR/${file} 对应编号 ${id} 未在 ${specPath} 定义`);
  }
  const adrTestRefs = new Set();
  for (const file of adrFiles) {
    const content = read(root, `docs/ADR/${file}`);
    for (const ref of collect(content, MD_TEST_REF_RE)) adrTestRefs.add(ref);
  }

  // 2. 源码锚点合法性与 @guard 文件存在性
  const srcSpecIds = new Set();
  const srcDecIds = new Set();
  const srcGuardRefs = new Set();
  for (const file of walk(join(root, 'src'), '.ts')) {
    const rel = relative(root, file).replace(/\\/g, '/');
    const content = readFileSync(file, 'utf8');
    for (const id of collectCommentAnchors(content, ANCHOR_SPEC_RE)) {
      if (!defined.has(id)) errors.push(`${rel} 引用未定义编号 ${id}`);
      else srcSpecIds.add(id);
    }
    for (const id of collectCommentAnchors(content, ANCHOR_DEC_RE)) {
      if (!defined.has(id)) errors.push(`${rel} 引用未定义编号 ${id}`);
      else srcDecIds.add(id);
    }
    for (const guard of collectCommentAnchors(content, ANCHOR_GUARD_RE)) {
      if (!isSafeTestRef(guard)) errors.push(`${rel} 的 @guard 路径非法：${guard}`);
      else if (!existsSync(join(root, guard))) errors.push(`${rel} 的 @guard 指向不存在的测试文件 ${guard}`);
      srcGuardRefs.add(guard);
    }
  }
  for (const id of frIds) {
    if (!srcSpecIds.has(id)) errors.push(`${id} 缺少 src 源码 @spec 锚点`);
  }
  for (const id of decIds) {
    if (!srcDecIds.has(id)) errors.push(`${id} 缺少 src 源码 @decision 锚点`);
  }

  // 3. SPEC 决策索引中声明的守护测试必须可在源码锚点或 ADR 中追溯
  for (const match of spec.matchAll(SPEC_DEC_GUARD_RE)) {
    const dec = match[1];
    if (!defined.has(dec)) continue;
    for (const ref of unique(collect(match[2], MD_TEST_REF_RE))) {
      if (!srcGuardRefs.has(ref) && !adrTestRefs.has(ref)) {
        errors.push(`${dec} 在 ${specPath} 声明的守护测试 ${ref} 未在源码 @guard 或 docs/ADR 中体现`);
      }
    }
  }

  // 4. 测试覆盖与测试中的编号合法性（仅统计确有 it 用例的测试文件）
  const testFrIds = new Set();
  for (const file of walk(join(root, 'tests'), '.test.ts')) {
    const rel = relative(root, file).replace(/\\/g, '/');
    const content = readFileSync(file, 'utf8');
    const hasCases = [...content.matchAll(IT_CALL_RE)].length > 0;
    const ids = unique([
      ...collectCommentAnchors(content, ANCHOR_SPEC_RE),
      ...collect(content, TEST_CASE_RE),
    ]);
    for (const id of ids) {
      if (!defined.has(id)) {
        errors.push(`${rel} 引用未定义编号 ${id}`);
      } else if (!hasCases) {
        errors.push(`${rel} 标注了 ${id} 但没有任何 it 用例（禁止假覆盖）`);
      } else {
        testFrIds.add(id);
      }
    }
  }
  for (const id of frIds) {
    if (!testFrIds.has(id)) errors.push(`${id} 缺少测试覆盖`);
  }

  // 5. 双向追溯矩阵完整性及矩阵内测试文件存在性
  if (!existsSync(join(root, matrixPath))) {
    errors.push(`缺少 ${matrixPath}（双向追溯矩阵）`);
  } else {
    const matrixContent = read(root, matrixPath);
    const matrixIds = new Set();
    for (const match of matrixContent.matchAll(MATRIX_RE)) {
      const id = match[1];
      const line = match[2];
      if (!defined.has(id)) errors.push(`${matrixPath} 引用未定义编号 ${id}`);
      if (matrixIds.has(id)) errors.push(`${matrixPath} 重复列出编号 ${id}`);
      matrixIds.add(id);
      const refs = unique(collect(line, MD_TEST_REF_RE));
      if (refs.length === 0) errors.push(`${matrixPath} 中 ${id} 缺少测试文件引用`);
      for (const ref of refs) {
        if (!isSafeTestRef(ref)) errors.push(`${matrixPath} 中 ${id} 的测试路径非法：${ref}`);
        else if (!existsSync(join(root, ref))) errors.push(`${matrixPath} 中 ${id} 引用不存在的测试文件 ${ref}`);
      }
    }
    for (const id of [...frIds, ...decIds]) {
      if (!matrixIds.has(id)) errors.push(`${id} 缺少 ${matrixPath} 追溯行`);
    }
  }

  return { ok: errors.length === 0, errors };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkTraceability(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
  if (result.ok) {
    console.log('SDD 追溯校验通过：FR / DEC / ADR / 源码锚点 / 测试 / 矩阵一致');
  } else {
    console.error(`SDD 追溯校验失败（${result.errors.length} 项）：`);
    for (const error of result.errors) console.error(`  - ${error}`);
    process.exit(1);
  }
}
