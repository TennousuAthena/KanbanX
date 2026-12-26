import { app, board } from './context.ts';
import { icon } from './icons.ts';
import { esc } from './util.ts';

/* =========================================================
   Markdown：摘要、便签、评论、说明、结果文件都用它排版。
   只认常用写法，先转义再排版，内容里的 HTML 一律当普通文字。
   [文字](#卡片编号) 会变成能点过去的卡片链接，agent 和人读的是同一份
   ========================================================= */
const MDC = (s) => /[`*_~=[\]#>|\\]|https?:|^\s*(?:[-+]|\d+[.)])\s/m.test(s); // 有没有可能是 Markdown；纯文字就不折腾

/* 一行之内：代码、粗体、斜体、删除线、标记、链接 */
export function mdi(src) {
  let s = String(src ?? '').replace(/\u0000/g, '');
  if (!MDC(s)) return esc(s);
  const keep = [],
    hold = (h) => `\u0000${keep.push(h) - 1}\u0000`;
  s = s
    .replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, q, c) =>
      hold(`<code>${esc(c.replace(/^ (.+) $/, '$1'))}</code>`),
    )
    .replace(/\\([\\`*_{}[\]()#+\-.!|~=<>])/g, (_, c) => hold(esc(c)));
  s = esc(s)
    .replace(/!?\[([^[\]\n]*)\]\(([^()\s]+)(?:\s+&quot;.*?&quot;)?\)/g, (m, t, u) => {
      if (u[0] === '#' && u.includes('/')) {
        const [b, i] = u.slice(1).split('/'),
          c = app.boards[b] && (app.boards[b] === board ? board.view : app.boards[b].view).cards[i];
        return c
          ? hold(
              `<a class="mref" role="button" tabindex="0" data-chb="${b}/${i}" title="${esc(app.boards[b].name)}">`,
            ) +
              (t || esc(c.title || '')) +
              hold('</a>')
          : t;
      } // 别的看板上的卡
      if (u[0] === '#') {
        const id = u.slice(1),
          c = (board.view || board.state).cards[id];
        return c
          ? hold(`<a class="mref" role="button" tabindex="0" data-focus="${id}" title="查看此卡片">`) +
              (t || esc(c.title || c.text || '')) +
              hold('</a>')
          : t;
      }
      return /^(https?:\/\/|mailto:)/i.test(u)
        ? hold(`<a href="${u}" target="_blank" rel="noopener noreferrer">`) + (t || u) + hold('</a>')
        : t;
    })
    .replace(
      /(^|[\s（(：，。])(https?:\/\/[^\s<>（）()，。；]+)/g,
      (m, a, u) =>
        a +
        hold(
          `<a href="${u}" target="_blank" rel="noopener noreferrer">${u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 42)}</a>`,
        ),
    )
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>')
    .replace(/(^|[^\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_(?=\S)([^_\n]*?\S)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>')
    .replace(/==(?=\S)([\s\S]*?\S)==/g, '<mark>$1</mark>');
  for (let n = 0; n < 3 && s.includes('\u0000'); n++) s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
  return s;
}

const MD_LI = /^( *)([-*+]|\d{1,9}[.)])( +)(.*)$/;

const MD_FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]*)/;

const MD_HR = /^ {0,3}([-*_])( *\1){2,} *$/;

export const mdCells = (l) =>
  l
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .replace(/\\\|/g, '\u0001')
    .split('|')
    .map((x) => x.trim().replace(/\u0001/g, '|'));

export const mdRule = (l) => /^ {0,3}\|? *:?-+:? *(\| *:?-+:? *)*\|? *$/.test(l || '') && /\|/.test(l);

/* 一段一段：标题、列表（能嵌套、能打勾）、表格、引用、代码块、分隔线 */
function mdBlocks(L) {
  const out = [];
  let i = 0,
    m;
  const starts = (k) =>
    MD_LI.test(L[k]) ||
    MD_FENCE.test(L[k]) ||
    /^ {0,3}(#{1,6} |>)/.test(L[k]) ||
    MD_HR.test(L[k]) ||
    (L[k].includes('|') && mdRule(L[k + 1]));
  while (i < L.length) {
    const l = L[i];
    if (!l.trim()) {
      i++;
      continue;
    }
    if ((m = l.match(MD_FENCE))) {
      const end = m[1],
        a = [];
      i++;
      while (
        i < L.length &&
        !(L[i].trim().startsWith(end) && !L[i].trim().slice(end.length).replace(/[`~]/g, '').trim())
      )
        a.push(L[i++]);
      i++;
      out.push(`<pre class="mc"${m[2] ? ` data-lang="${esc(m[2])}"` : ''}><code>${esc(a.join('\n'))}</code></pre>`);
      continue;
    }
    if ((m = l.match(/^ {0,3}(#{1,6}) +(.*?)(?: +#+)? *$/))) {
      const n = Math.min(m[1].length, 4);
      out.push(`<h${n}>${mdi(m[2])}</h${n}>`);
      i++;
      continue;
    }
    if (MD_HR.test(l)) {
      out.push('<hr>');
      i++;
      continue;
    }
    if (/^ {0,3}>/.test(l)) {
      const a = [];
      while (i < L.length && /^ {0,3}>/.test(L[i])) a.push(L[i++].replace(/^ {0,3}> ?/, ''));
      out.push(`<blockquote>${mdBlocks(a)}</blockquote>`);
      continue;
    }
    if (l.includes('|') && mdRule(L[i + 1])) {
      const hd = mdCells(l),
        al = mdCells(L[i + 1]).map((x) => (/^:.*:$/.test(x) ? 'center' : /:$/.test(x) ? 'right' : '')),
        row = (r, t) =>
          `<tr>${hd.map((_, k) => `<${t}${al[k] ? ` style="text-align:${al[k]}"` : ''}>${mdi(r[k] || '')}</${t}>`).join('')}</tr>`,
        b = [];
      i += 2;
      while (i < L.length && L[i].trim() && L[i].includes('|')) b.push(row(mdCells(L[i++]), 'td'));
      out.push(`<div class="mt-w"><table><thead>${row(hd, 'th')}</thead><tbody>${b.join('')}</tbody></table></div>`);
      continue;
    }
    if ((m = l.match(MD_LI))) {
      const base = m[1].length,
        num = /\d/.test(m[2]),
        first = parseInt(m[2], 10),
        items = [];
      while (
        i < L.length &&
        (m = L[i].match(MD_LI)) &&
        m[1].length >= base &&
        m[1].length < base + 2 &&
        /\d/.test(m[2]) === num
      ) {
        const pad = m[1].length + m[2].length + Math.min(m[3].length, 4),
          a = [m[4]];
        i++;
        while (i < L.length) {
          if (!L[i].trim()) {
            if (i + 1 < L.length && /^ +/.test(L[i + 1]) && L[i + 1].search(/\S/) >= base + 2) {
              a.push('');
              i++;
              continue;
            }
            break;
          }
          const ind = L[i].search(/\S/);
          if (ind >= Math.min(pad, base + 2)) a.push(L[i++].slice(Math.min(ind, pad)));
          else if (!starts(i)) a.push(L[i++].trim());
          else break;
        }
        const k = a[0].match(/^\[([ xX])\] +(.*)$/);
        if (k) a[0] = k[2];
        const p = a.findIndex(
            (x, n) => n && (!x.trim() || MD_LI.test(x) || MD_FENCE.test(x) || /^ {0,3}(#{1,6} |>)/.test(x)),
          ),
          h = (p < 0 ? a : a.slice(0, p)).map(mdi).join('<br>'),
          r = p < 0 ? '' : mdBlocks(a.slice(p));
        items.push(
          k
            ? `<li class="ck${k[1] === ' ' ? '' : ' on'}">${icon(k[1] === ' ' ? 'plan' : 'done')}<div>${h}${r}</div></li>`
            : `<li>${h}${r}</li>`,
        );
        while (
          i < L.length &&
          !L[i].trim() &&
          i + 1 < L.length &&
          (m = L[i + 1].match(MD_LI)) &&
          m[1].length >= base &&
          m[1].length < base + 2 &&
          /\d/.test(m[2]) === num
        )
          i++;
      }
      out.push(
        num ? `<ol${first > 1 ? ` start="${first}"` : ''}>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`,
      );
      continue;
    }
    const a = [l];
    i++;
    while (i < L.length && L[i].trim() && !starts(i)) a.push(L[i++]);
    out.push(`<p>${a.map((x) => mdi(x.trim())).join('<br>')}</p>`);
  }
  return out.join('');
}

export const md = (src) =>
  mdBlocks(
    String(src ?? '')
      .replace(/[\u0000\u0001]/g, '')
      .replace(/\r\n?/g, '\n')
      .replace(/\t/g, '    ')
      .split('\n'),
  );

/* 去掉记号，只留文字：卡片上放不下整篇时用 */
export const mdPlain = (s) =>
  String(s ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/^ {0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|==|`)/g, '')
    .replace(/^\|?[\s:|-]+\|?$/gm, '')
    .replace(/\|/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim();

export const bare = (t) => mdPlain(String(t).replace(/\[([^\]]+)\]\(#[^)]+\)/g, '「$1」'));
