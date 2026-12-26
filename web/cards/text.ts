import { board } from '../../core/context.ts';
import { md, mdi, mdPlain } from '../../core/md.ts';
import { firstSay } from '../../core/tells.ts';

/* 一段话怎么放：第一句是结论，写深一点；后面是理由，浅一点。
   两百字以内整段写出来，不逼你点“展开”；再长就在句号那里收住，不从半句话中间切断 */
const TXT_MAX = 200;

export type Fold = { key: string; open: boolean };
/* h、r、md 都是排好版的 HTML，由 core/md.ts 转义过 */
export type TextView = { h?: string; r?: string; md?: string; clip?: boolean; fold?: Fold };

export const isLong = (s) => mdPlain(s || '').length > 32 || /\n/.test(String(s || '').trim());

export function para(s): TextView {
  const [h, r] = mdPlain(s).length > 44 ? firstSay(s) : [s, ''];
  return r ? { h: mdi(h), r: mdi(r) } : { h: mdi(s) };
}

function cutAt(p: string, n: number) {
  const i = Math.max(...['。', '；', '！', '？'].map((x) => p.lastIndexOf(x, n)));
  return i > n * 0.45 ? p.slice(0, i + 1) : p.slice(0, n) + '…';
}

export function text(c, f: string, n = TXT_MAX): TextView {
  const s = c[f] || '',
    p = mdPlain(s),
    key = `t:${c.id}:${f}`,
    rich = /\n/.test(s.trim());
  if (p.length <= n && !rich) return para(s);
  if (board.open[key]) return { md: md(s), fold: { key, open: true } };
  if (!rich) return { ...para(cutAt(p, n)), fold: { key, open: false } };
  return p.length <= n && s.trim().split('\n').length <= 9
    ? { md: md(s) }
    : { md: md(s), clip: true, fold: { key, open: false } };
}
