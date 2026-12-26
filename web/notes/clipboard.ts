import { removeCard } from '../../core/actions.ts';
import { app, board, live } from '../../core/context.ts';
import { M_ZH, mediaSay, toneCls } from '../../core/notes.ts';
import { pad2 } from '../../core/time.ts';
import { clamp, uid } from '../../core/util.ts';
import { $, isTyping } from '../dom.ts';
import { commitEdit } from '../edit/form.ts';
import { addMedia, spotNow, stickNew } from './add.ts';
import { typeIn } from './edit.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { say } from '../ui/toast.ts';

/* 从剪贴板认文件：截图没有像样的名字，按时间起一个 */
const shotName = (f) => {
  const d = new Date(),
    n = `图片 ${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}.${pad2(d.getMinutes())}.${pad2(d.getSeconds())}`;
  return /^(image|粘贴的图片)\.\w+$/i.test(f.name || 'image.png') && /^image\//.test(f.type)
    ? new File([f], `${n}.${f.type.split('/')[1].replace(/\+.*/, '').replace('jpeg', 'jpg')}`, { type: f.type })
    : f;
};

/* 表格软件和文档复制出来的，既有字又有一张截图：要的是字。网页上复制的图，那段 HTML 里只有一个 <img> */
function clipOf(dt) {
  const F = [...dt.files].map(shotName),
    html = dt.getData('text/html'),
    text = dt.getData('text/plain'),
    said = html ? new DOMParser().parseFromString(html, 'text/html').body.textContent.trim() : '';
  return F.length && !(said && text.trim())
    ? { files: F }
    : { text: (html && htmlMd(html)) || tabMd(text) || text.replace(/\r\n?/g, '\n').trim() };
}

/* 选中一张便签 ⌘C 或 ⌘X，再 ⌘V 就是另一张，换一块看板也行。剪贴板里的东西可能是别处来的，只认得出的字段才收 */
const N_CLIP = 'application/x-board-note';

const refOk = (r) => typeof r === 'string' && /^(idb|asset|srv|demo):[\w.-]+$/.test(r);

const cleanMedia = (A) =>
  (Array.isArray(A) ? A : [])
    .slice(0, 60)
    .filter((m) => m && refOk(m.src))
    .map((m) => ({
      id: uid('m'),
      t: M_ZH[m.t] ? m.t : 'file',
      name: String(m.name || '附件').slice(0, 120),
      type: String(m.type || '').slice(0, 80),
      size: +m.size || 0,
      ...(+m.w > 0 && +m.h > 0 ? { w: +m.w, h: +m.h } : {}),
      ...(+m.dur > 0 ? { dur: +m.dur } : {}),
      src: m.src,
      ...(refOk(m.pre) ? { pre: m.pre } : {}),
    }));

export function noteCopy(e) {
  const c = board.sel && app.mode === 'board' && !ui.lens && !ui.viewer && board.view.cards[board.sel];
  if (!c || c.kind !== 'note' || isTyping() || String(getSelection()) || !e.clipboardData) return;
  e.preventDefault();
  e.clipboardData.setData(N_CLIP, JSON.stringify({ text: c.text, media: c.media, tone: c.tone, w: c.w }));
  e.clipboardData.setData('text/plain', c.text || mediaSay(c.media));
  if (e.type === 'cut' && live()) removeCard(c.id);
  else say('已复制便签');
}

/* 白板上直接 ⌘V：有图就贴图，有字就贴字，都在鼠标那里。正在写便签，图加进这张；光标在别的输入框里，不抢 */
export function notePaste(e) {
  if (e.defaultPrevented || !app.started || ui.viewer || !e.clipboardData || !$('#intro').hidden) return;
  const t = document.activeElement,
    own = board.edit && board.edit.kind === 'note' && board.els[board.edit.id] && board.els[board.edit.id].contains(t);
  if (isTyping() && !own) return;
  const c = clipOf(e.clipboardData);
  if (!c.files && !c.text) return;
  if (own) {
    if (c.files) {
      e.preventDefault();
      addMedia(c.files, { id: board.edit.id });
    } else if (t.tagName === 'TEXTAREA' && c.text !== e.clipboardData.getData('text/plain').trim()) {
      e.preventDefault();
      typeIn(t, c.text);
    }
    return;
  }
  if (ui.help || ui.lens || ui.switcher) return;
  e.preventDefault();
  if (app.mode !== 'board') {
    say('请先打开一块看板，再粘贴');
    return;
  }
  if (!live()) {
    say('回放期间无法编辑');
    return;
  }
  if (board.edit) commitEdit();
  closePop();
  const at = spotNow();
  let n = null;
  try {
    n = JSON.parse(e.clipboardData.getData(N_CLIP) || 'null');
  } catch (z) {
    /* 不是便签 */
  }
  if (n && typeof n === 'object') {
    const A = cleanMedia(n.media),
      t = String(n.text || '');
    if (A.length || t) {
      stickNew(
        { text: t, media: A, tone: toneCls(n.tone) ? n.tone : '', w: +n.w > 0 ? clamp(+n.w, 140, 960) : 0 },
        at,
        '粘贴便签',
      );
      return;
    }
  }
  if (c.files) addMedia(c.files, at);
  else if (c.text.length > 8000)
    addMedia([new File([c.text], '粘贴的文字.txt', { type: 'text/plain' })], at).then(
      (id) => id && say('文字较长，已作为文件添加', true),
    );
  else {
    stickNew({ text: c.text }, at, '粘贴便签');
    say('已粘贴为便签', true);
  }
}

/* 从网页、文档里复制的标题、列表、表格、链接，换成 Markdown；没有这些结构就用纯文字 */
function htmlMd(html) {
  const d = new DOMParser().parseFromString(html, 'text/html').body;
  d.querySelectorAll('style,script,meta,title,template').forEach((x) => x.remove());
  if (!d.querySelector('table,ul,ol,h1,h2,h3,h4,h5,h6,pre,blockquote,a[href^=http],strong,b,em,i,code')) return '';
  const BLK =
      /^(P|DIV|H[1-6]|UL|OL|LI|PRE|BLOCKQUOTE|TABLE|HR|SECTION|ARTICLE|HEADER|FOOTER|MAIN|FIGURE|FIGCAPTION|DL|DT|DD)$/,
    light = (el) => /font-weight:\s*(normal|[1-4]00)/.test(el.getAttribute('style') || '');
  const one = (c) => {
    if (c.nodeType === 3) return c.nodeValue.replace(/\s+/g, ' ');
    if (c.nodeType !== 1) return '';
    const t = c.tagName,
      x = () => inl(c),
      put1 = (q) => {
        const v = x(),
          m = v.match(/^(\s*)([\s\S]*?)(\s*)$/);
        return m[2] && !m[2].includes('\n') ? m[1] + q + m[2] + q + m[3] : v;
      };
    if (t === 'BR') return '\n';
    if (t === 'IMG') return '';
    if (/^(B|STRONG)$/.test(t) && !light(c)) return put1('**');
    if (/^(I|EM)$/.test(t)) return put1('*');
    if (/^(S|DEL|STRIKE)$/.test(t)) return put1('~~');
    if (t === 'CODE') return '`' + c.textContent.trim() + '`';
    if (t === 'A' && /^https?:/i.test(c.getAttribute('href') || '')) {
      const u = c.getAttribute('href').replace(/\s/g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29'),
        w = x()
          .replace(/[[\]\n]/g, ' ')
          .trim();
      return w && w !== u ? `[${w}](${u})` : u;
    }
    return x();
  };
  const inl = (n) => [...n.childNodes].map(one).join('');
  const blk = (n) => {
    const out = [];
    let run = '';
    const flush = () => {
      const s = run
        .split('\n')
        .map((l) => l.trim())
        .join('\n')
        .trim();
      if (s) out.push(s);
      run = '';
    };
    for (const c of n.childNodes) {
      const t = c.nodeType === 1 ? c.tagName : '';
      if (!BLK.test(t)) {
        if (t && c.querySelector('p,div,ul,ol,table,h1,h2,h3,pre')) {
          flush();
          out.push(...blk(c));
        } else run += one(c);
        continue;
      }
      flush();
      if (/^H\d$/.test(t)) {
        const s = inl(c)
          .replace(/\s*\n\s*/g, ' ')
          .replace(/\*\*/g, '')
          .trim();
        if (s) out.push('#'.repeat(Math.min(4, +t[1])) + ' ' + s);
      } else if (t === 'HR') out.push('---');
      else if (t === 'PRE') out.push('```\n' + c.textContent.replace(/\n+$/, '') + '\n```');
      else if (t === 'BLOCKQUOTE')
        out.push(
          blk(c)
            .join('\n\n')
            .split('\n')
            .map((l) => '> ' + l)
            .join('\n'),
        );
      else if (t === 'TABLE')
        out.push(
          cells(
            [...c.rows].map((r) =>
              [...r.cells].map((x) =>
                inl(x)
                  .replace(/\s*\n\s*/g, ' ')
                  .trim(),
              ),
            ),
          ),
        );
      else if (t === 'UL' || t === 'OL') {
        let i = +c.getAttribute('start') || 1;
        out.push(
          [...c.children]
            .filter((x) => x.tagName === 'LI')
            .map((li) => {
              const box = li.querySelector('input[type=checkbox]'),
                p =
                  (t === 'OL' ? i++ + '. ' : '- ') +
                  (box ? `[${box.checked || box.hasAttribute('checked') ? 'x' : ' '}] ` : ''),
                s = blk(li).join('\n').split('\n');
              return (
                p +
                (s[0] || '') +
                s
                  .slice(1)
                  .map((l) => '\n' + ' '.repeat(t === 'OL' ? 3 : 2) + l)
                  .join('')
              );
            })
            .join('\n'),
        );
      } else out.push(...blk(c));
    }
    flush();
    return out;
  };
  return blk(d)
    .filter(Boolean)
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const cells = (R) => {
  R = R.filter((r) => r.some((x) => x));
  if (!R.length) return '';
  const n = Math.max(...R.map((r) => r.length)),
    row = (r) =>
      '| ' + Array.from({ length: n }, (_, i) => String(r[i] || '').replace(/\|/g, '\\|')).join(' | ') + ' |';
  return n < 2
    ? R.map((r) => r[0]).join('\n')
    : [row(R[0]), '|' + ' --- |'.repeat(n), ...R.slice(1).map(row)].join('\n');
};

const tabMd = (t) => {
  const L = String(t || '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .split('\n')
    .map((l) => l.split('\t'));
  return L.length > 1 && L[0].length > 1 && L.every((r) => r.length === L[0].length)
    ? cells(L.map((r) => r.map((x) => x.trim())))
    : '';
};
