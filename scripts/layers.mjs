#!/usr/bin/env node
/* 守住分层：
   - core/ 不认识页面，也不能互相绕成圈，服务端和网页才能共用同一份；
   - 组件只管显示，数据从外面传进来 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const list = (d) =>
  fs
    .readdirSync(path.join(decodeURIComponent(ROOT), d), { recursive: true })
    .filter((f) => /\.(ts|svelte)$/.test(f))
    .map((f) => `${d}/${f}`);
const files = ['core', 'web', 'demo'].flatMap(list),
  bad = [],
  uses = {};
for (const f of files) {
  const s = fs.readFileSync(path.join(decodeURIComponent(ROOT), f), 'utf8');
  uses[f] = [...s.matchAll(/^\s*import [^;]*?from '(\.[^']+)'/gm)].map((m) =>
    path.posix.join(path.posix.dirname(f), m[1]),
  );
  if (f.endsWith('.svelte'))
    for (const t of uses[f])
      if (/^(core\/context|web\/state)\.ts$/.test(t)) bad.push(`${f} 直接读了状态 ${t}：先整理成数据再传进来`);
  if (!f.startsWith('core/')) continue;
  for (const t of uses[f]) if (!t.startsWith('core/')) bad.push(`${f} 引用了核心以外的 ${t}`);
  const dom = s
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
    .match(/\b(document|window|navigator|localStorage|innerWidth|requestAnimationFrame|getComputedStyle)\b/);
  if (dom) bad.push(`${f} 用到了页面的 ${dom[0]}`);
}
/* 找圈 */
const seen = {},
  stack = [];
const walk = (f) => {
  seen[f] = 1;
  stack.push(f);
  for (const t of uses[f] || [])
    if (t.startsWith('core/')) {
      if (seen[t] === 1) bad.push('绕成了圈：' + [...stack.slice(stack.indexOf(t)), t].join(' → '));
      else if (!seen[t]) walk(t);
    }
  stack.pop();
  seen[f] = 2;
};
for (const f of files) if (f.startsWith('core/') && !seen[f]) walk(f);
if (bad.length) {
  console.log(bad.join('\n'));
  process.exit(1);
}
console.log(`分层没问题：核心 ${files.filter((f) => f.startsWith('core/')).length} 个模块`);
