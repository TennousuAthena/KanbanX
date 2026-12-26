import { board, nameOf } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { md, mdi, mdPlain } from '../../core/md.ts';
import { firstSay } from '../../core/tells.ts';
import { fmtShort } from '../../core/time.ts';
import { esc, fileName } from '../../core/util.ts';
import { av } from '../mates/face.ts';
import { fileIcon, pa, pin } from './parts.ts';

/* ---------- 卡片里面：步骤、长文字 ---------- */
/* 一段话怎么放：第一句是结论，写深一点；后面是理由，浅一点。
   两百字以内整段写出来，不逼你点“展开”；再长就在句号那里收住，不从半句话中间切断 */
const TXT_MAX = 200;

export const isLong = (s) => mdPlain(s || '').length > 32 || /\n/.test(String(s || '').trim());

export function para(s) {
  const [h, r] = mdPlain(s).length > 44 ? firstSay(s) : [s, ''];
  return r ? `<b class="ld">${mdi(h)}</b><span class="rst">${mdi(r)}</span>` : mdi(s);
}

function cutAt(p, n) {
  const i = Math.max(...['。', '；', '！', '？'].map((x) => p.lastIndexOf(x, n)));
  return i > n * 0.45 ? p.slice(0, i + 1) : p.slice(0, n) + '…';
}

export function txt(c, f, n = TXT_MAX) {
  const s = c[f] || '',
    p = mdPlain(s),
    key = `t:${c.id}:${f}`,
    rich = /\n/.test(s.trim());
  if (p.length <= n && !rich) return para(s);
  if (board.open[key])
    return `<div class="md">${md(s)}</div><button class="lnk fx" data-fold="${key}">${icon('upc')}收起</button>`;
  if (rich)
    return p.length <= n && s.trim().split('\n').length <= 9
      ? `<div class="md">${md(s)}</div>`
      : `<div class="md clip">${md(s)}</div><button class="lnk fx" data-fold="${key}">展开${icon('down')}</button>`;
  return `${para(cutAt(p, n))}<button class="lnk fx" data-fold="${key}">展开${icon('down')}</button>`;
}

export function filesHTML(c, bid, max = 4) {
  const key = 'o:' + c.id + ':f',
    a = c.files || [],
    cut = a.length > max && !board.open[key];
  return (
    a
      .map((f, i) =>
        cut && i >= max - 1
          ? ''
          : `<span class="file"${bid ? ` data-b="${bid}"` : ''} data-file="${i}" data-id="${c.id}" ${bid ? '' : pa('file:' + i, f)} title="${esc(f)}" data-why="打开文件">${fileIcon(f)}<span>${esc(fileName(f))}</span>${bid ? '' : pin(c, 'file:' + i)}</span>`,
      )
      .join('') +
    (a.length > max && !bid
      ? `<button class="file more" data-fold="${key}">${cut ? `其余 ${a.length - max + 1} 个` : '收起'}</button>`
      : '')
  );
}

export const msgHTML = (m) =>
  `<div class="msg">${av(m.by, true)}<div class="mt"><b>${nameOf(m.by)}</b>${fmtShort(m.at)}</div><div class="mb md">${md(m.text)}</div></div>`;
