/**
 * 产物体积门禁（接在 `npm run verify` 的 build 之后）。
 *
 * 为什么需要：2026-12-20 之前 `ice-agent-console` 是**单个 2.2MB（gzip 654KB）的 boot chunk**，
 * 首屏把工艺图、对话、图表库、图表 DSL、控件库、表单 DSL、markdown-it 全下下来。
 * 那一轮做了三件事把首屏压到 gzip ~256KB：
 *   1. `ice-web-components` 补 `sideEffects: false` + `exports`（消费方才能摇树）；
 *   2. webpack `resolve.mainFields: ['module', 'main']`（不命中 UMD，避免 CJS/ESM 双份）；
 *   3. 图表图层（`ice-chart` + `ice-chart-dsl`）拆成异步 chunk，首图落墨后空闲预取。
 *
 * 这条门禁钉住结果、只许降不许涨：
 *   - **首屏 JS（index.html 直接引用的脚本）gzip ≤ BOOT_GZ_BUDGET**；
 *   - **全部 JS gzip ≤ TOTAL_GZ_BUDGET**（防"拆了 chunk 但总包涨回去"）；
 *   - **必须存在非首屏异步 chunk ≥ LAZY_MIN_GZ**（图表图层拆出去了；被合回 boot 会立刻红）。
 *
 * 用法：`npm run check:bundle`（先 build）；`--json` 打印原始数字。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import process from 'node:process';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');

/** 首屏 JS（boot）gzip 预算：2026-12-20 实测 256KB，留 ~10% 波动余量。只许降。 */
const BOOT_GZ_BUDGET = 280 * 1024;
/** 全部 JS gzip 预算：实测 367KB（boot 256 + chart 110 + chart-layer 1）。只许降。 */
const TOTAL_GZ_BUDGET = 420 * 1024;
/** 异步 chunk 最小体积（gzip）：图表图层（ice-chart + ice-chart-dsl）实测 ~110KB。 */
const LAZY_MIN_GZ = 80 * 1024;

function gzSize(buf) {
  return zlib.gzipSync(buf).length;
}

function readIf(file) {
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

const html = readIf(path.join(DIST, 'index.html'));
if (!html) {
  console.error('check:bundle 需要先构建：dist/index.html 不存在（先 npm run build）');
  process.exit(1);
}

const htmlText = html.toString('utf8');
const initialFiles = Array.from(htmlText.matchAll(/<script[^>]+src=["']?([^"'\s>]+)/g))
  .map((m) => m[1].replace(/^\.\//, ''))
  .filter((src) => !/^https?:/.test(src));

const allJs = fs
  .readdirSync(DIST)
  .filter((name) => name.endsWith('.js'))
  .map((name) => {
    const buf = fs.readFileSync(path.join(DIST, name));
    return { name, raw: buf.length, gz: gzSize(buf) };
  })
  .sort((a, b) => b.gz - a.gz);

const initial = allJs.filter((f) => initialFiles.includes(f.name));
const lazy = allJs.filter((f) => !initialFiles.includes(f.name));
const sumGz = (list) => list.reduce((n, f) => n + f.gz, 0);

const bootGz = sumGz(initial);
const totalGz = sumGz(allJs);
const maxLazyGz = lazy.length ? Math.max(...lazy.map((f) => f.gz)) : 0;

const problems = [];
if (initial.length === 0) problems.push('index.html 里没有找到任何本地 script（产物异常）');
if (bootGz > BOOT_GZ_BUDGET) problems.push(`首屏 JS gzip ${(bootGz / 1024).toFixed(0)}KB > 预算 ${(BOOT_GZ_BUDGET / 1024).toFixed(0)}KB`);
if (totalGz > TOTAL_GZ_BUDGET) problems.push(`全部 JS gzip ${(totalGz / 1024).toFixed(0)}KB > 预算 ${(TOTAL_GZ_BUDGET / 1024).toFixed(0)}KB`);
if (maxLazyGz < LAZY_MIN_GZ) {
  problems.push(
    `最大的异步 chunk 只有 ${(maxLazyGz / 1024).toFixed(0)}KB gzip（< ${(LAZY_MIN_GZ / 1024).toFixed(0)}KB）—— 图表图层是不是又被合回首屏了？`
  );
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ initial, lazy, bootGz, totalGz, maxLazyGz }, null, 2));
} else {
  const line = (f) => `  ${f.name.padEnd(28)} ${String((f.raw / 1024).toFixed(0)).padStart(5)}KB raw  ${String((f.gz / 1024).toFixed(0)).padStart(4)}KB gz`;
  console.log(`首屏 JS（index.html 直接引用）：${(bootGz / 1024).toFixed(0)}KB gz / 预算 ${(BOOT_GZ_BUDGET / 1024).toFixed(0)}KB gz`);
  initial.forEach((f) => console.log(line(f)));
  console.log(`异步 chunk（按需加载）：最大 ${(maxLazyGz / 1024).toFixed(0)}KB gz / 下限 ${(LAZY_MIN_GZ / 1024).toFixed(0)}KB gz`);
  lazy.forEach((f) => console.log(line(f)));
  console.log(`全部 JS：${(totalGz / 1024).toFixed(0)}KB gz / 预算 ${(TOTAL_GZ_BUDGET / 1024).toFixed(0)}KB gz`);
}

if (problems.length) {
  console.error('\ncheck:bundle 失败：');
  problems.forEach((p) => console.error('  - ' + p));
  process.exit(1);
}
console.log('\ncheck:bundle 通过（首屏 / 异步拆分 / 总包均在预算内）');
