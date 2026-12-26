#!/usr/bin/env node
/* 把真 agent 跑出来的看板放进演示页：node scripts/real.mjs <BOARD_HOME>#看板编号=说明=图标 …
   时间、内容都照原样，只去掉本机的路径 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withCss } from '../server/daemon.mjs';
const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  want = process.argv.slice(2),
  out = {};
for (const w of want) {
  const [at, why, icon] = w.split('='),
    [home, id] = at.split('#'),
    ix = JSON.parse(fs.readFileSync(path.join(home, 'index.json'), 'utf8')),
    b = ix.boards[id];
  if (!b) throw new Error('没有这块看板：' + id);
  const dir = b.dir,
    clean = (s) =>
      s
        .split(dir)
        .join('.')
        .replace(/127\.0\.0\.1:\d+\/#\w+/g, '…')
        .replace(/\/(?:Volumes|Users|private|tmp)\/[^\s"'，。；）)]*/g, '…'),
    log = fs
      .readFileSync(path.join(home, 'boards', id + '.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l)),
    docs = {},
    pics = {};
  for (const e of log)
    for (const c of [e.card, e.patch])
      for (const m of (c && c.media) || []) {
        const ref = m.pre || m.src,
          f = String(ref || '').replace(/^srv:/, ''),
          ext = path.extname(f).slice(1),
          at = path.join(home, 'media', id, path.basename(f));
        if (/^(png|jpe?g|gif|webp)$/.test(ext) && fs.existsSync(at) && fs.statSync(at).size < 4e5)
          pics[ref] = `data:image/${ext.replace('jpg', 'jpeg')};base64,${fs.readFileSync(at).toString('base64')}`;
      } // 便签里的图：不大的一起带走
  for (const e of log)
    for (const c of [e.card, e.patch])
      if (c && c.paths) {
        c.files.forEach((f, i) => {
          const p = c.paths[i];
          if (/\.(md|txt|csv|html)$/i.test(f) && fs.existsSync(p) && fs.statSync(p).size < 40e3)
            docs[f] = clean(
              /\.html$/i.test(f)
                ? withCss(fs.readFileSync(p, 'utf8'), (h) => {
                    const q = path.resolve(path.dirname(p), h);
                    return q.startsWith(dir + path.sep) && fs.existsSync(q) ? q : null;
                  })
                : fs.readFileSync(p, 'utf8'),
            );
        });
        delete c.paths;
      }
  const L = JSON.parse(clean(JSON.stringify(log)));
  for (const e of L) delete e.i;
  out[id] = {
    name: b.name,
    icon: icon || null,
    why,
    agents: b.agents.map((a) => ({ id: a.id, name: a.name, c: a.c, job: a.job || '', shape: a.shape })),
    log: L,
    docs,
    ...(Object.keys(pics).length ? { pics } : {}),
  };
}
fs.writeFileSync(
  path.join(HERE, 'src/12e-real.js'),
  `/* =========================================================
   真 agent 跑出来的几块看板。由 scripts/real.mjs 从看板服务的存档里导出，内容一个字没改。
   点开先从头放一遍，看它是怎么一步步长出来的
   ========================================================= */
const RANS = ${JSON.stringify(out).replace(/</g, '\\u003c')};
{ const own = {}; for (const k in RANS) { const r = RANS[k], end = Math.max(...r.log.map(e => e.t)); own['r_' + k] = { name: r.name, icon: r.icon, why: r.why, real: 1, agents: r.agents.map(a => [a.id, a.name, a.c, a.job]), seed() { const d = Date.now() - 90e3 - end, mv = o => { for (const f of ['at', 'started', 'finished', 'decidedAt', 'focus', 'since', 'eta', 'quietAt', 'okd']) if (typeof o[f] === 'number' && o[f] > 1e12) o[f] += d; if (o.edited) mv(o.edited); if (o.ack && o.ack.for) o.ack.for += d; if (o.ext) mv(o.ext); }; for (const e of clone(r.log)) { e.t += d; for (const c of [e.card, e.patch]) if (c) mv(c); emit(e); } }, then: () => { if (!B.shown1) { B.shown1 = 1; later(() => { if (B.id === 'x_r_' + k && live() && !PLAY) togglePlay(); }, 900); } } }; }
  const rest = { ...SCENES }; for (const k in SCENES) delete SCENES[k]; Object.assign(SCENES, own, rest); for (const k in own) STORIES['x_' + k] = { SCRIPT: {}, BEATS: {}, QA: {} }; }
`,
);
console.log(
  '放进去',
  Object.values(out)
    .map((r) => `${r.name}（${r.log.length} 条，${Object.keys(r.docs).length} 份文件）`)
    .join('、'),
  Math.round(fs.statSync(path.join(HERE, 'src/12e-real.js')).size / 1024) + ' KB',
);
