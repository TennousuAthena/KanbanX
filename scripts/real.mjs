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
const to = path.join(HERE, 'demo/real.json');
fs.writeFileSync(to, JSON.stringify(out) + '\n');
const names = Object.values(out).map((r) => `${r.name}（${r.log.length} 条，${Object.keys(r.docs).length} 份文件）`);
console.log('放进去', names.join('、'), Math.round(fs.statSync(to).size / 1024) + ' KB');
