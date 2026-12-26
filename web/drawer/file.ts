import { samples } from '../samples.ts';
import { mdLink } from '../../core/cards.ts';
import { app, board, inBoard } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { md, mdPlain } from '../../core/md.ts';
import { agentSummary } from '../../core/summary.ts';
import { TERM } from '../../core/terms.ts';
import { fmtWhen } from '../../core/time.ts';
import { esc, shortT } from '../../core/util.ts';
import { fileIcon } from '../cards/parts.ts';
import { $ } from '../dom.ts';
import { openDrawer } from './drawer.ts';
import { liveDoc } from '../live/live.ts';
import { av } from '../mates/face.ts';
import { noteDoc } from '../notes/play.ts';
import { none } from '../sidebar/inbox.ts';
import { ui } from '../state.ts';
import { setHTML } from '../ui/patch.ts';
import { say } from '../ui/toast.ts';

const docM = (c) => (c && ui.doc.mid ? (c.media || []).find((m) => m.id === ui.doc.mid) : null);

/* 结果卡自带的数字、图、步骤，排成一篇报告 */
function reportOf(c) {
  const L = ['# ' + c.title, ''],
    src = Object.values(board.view.edges).find((e) => e.to === c.id && e.rel === '产出'),
    a = src && board.view.cards[src.from],
    rel = Object.values(board.view.edges)
      .filter(
        (e) => (e.from === c.id || e.to === c.id || (a && (e.from === a.id || e.to === a.id))) && e.rel !== '产出',
      )
      .map((e) => ({ rel: e.rel, c: board.view.cards[[c.id, a && a.id].includes(e.from) ? e.to : e.from] }))
      .filter((x) => x.c);
  if (c.summary) L.push('> ' + c.summary, '');
  if (c.look) L.push('## 结论', '', c.look, '');
  if (c.metrics)
    L.push(
      '## 数字',
      '',
      '| 指标 | 数值 | 说明 |',
      '|---|--:|---|',
      ...c.metrics.map((m) => `| ${m.k} | **${m.v}** | ${m.note || TERM[m.k] || ''} |`),
      '',
    );
  if (c.chart)
    L.push(
      '## ' + (c.chart.title || '分项'),
      '',
      `| | ${c.chart.series.map((x) => x.name).join(' | ')} |`,
      `|---|${c.chart.series.map(() => '--:').join('|')}|`,
      ...c.chart.classes.map((k, i) => `| ${k} | ${c.chart.series.map((x) => x.values[i].toFixed(2)).join(' | ')} |`),
      '',
    );
  if (a && a.steps && a.steps.length) L.push('## 执行过程', '', ...a.steps.map((x, i) => `${i + 1}. ${x.t}`), '');
  if (a && a.tool) L.push('```sh', a.tool, '```', '');
  if (rel.length) L.push('## 相关', '', ...rel.map((x) => `- ${x.rel}：${mdLink(x.c)}`), '');
  return L.join('\n');
}

const docOf = (c, f) => {
  const own = samples.runs[board.id.replace(/^x_r_/, '')],
    d = (own && own.docs[f]) || samples.docs[f];
  return typeof d === 'function' ? d(c) : d || (/\.md$/i.test(f) ? reportOf(c) : '');
};

export function openFile(id, i, b = board) {
  const c = b.view.cards[id];
  if (!c || !(c.files || [])[i]) return;
  ui.doc = { b: b.id, id, i };
  openDrawer('file');
}

export const inDoc = (fn) => (ui.doc && app.boards[ui.doc.b] ? inBoard(app.boards[ui.doc.b], fn) : fn());

export function renderFile() {
  inDoc(() => {
    const c = ui.doc && board.view.cards[ui.doc.id],
      at = docM(c),
      f = at ? at.name || '未命名' : c && (c.files || [])[ui.doc.i],
      p = $('#pane-file');
    if (!f) {
      setHTML(p, none('file', '尚未打开文件'));
      return;
    }
    const L = at ? noteDoc(at) : app.live ? liveDoc(board, c, ui.doc.i) : null,
      t = L ? L.text || '' : docOf(c, f),
      ext = f.split('.').pop().toLowerCase(),
      body =
        L && L.pdf
          ? `<iframe class="rd-pdf" src="${esc(L.pdf)}#view=FitH" title="${esc(f)}"></iframe>`
          : L && !L.text
            ? L.img
              ? `<div class="rd-svg"><img src="${L.img}" alt="${esc(f)}"></div>`
              : `<div class="rd-no">${fileIcon(f)}<p>${L.wait ? '正在打开…' : esc(L.err || '文件为空')}</p>${L.path ? `<code>${esc(L.path)}</code>` : ''}</div>`
            : !t
              ? `<div class="rd-no">${fileIcon(f)}<p>演示中未包含此文件的内容</p></div>`
              : ext === 'md'
                ? `<div class="md">${md(t)}</div>`
                : ext === 'svg'
                  ? `<div class="rd-svg">${t}</div>`
                  : /^html?$/.test(ext)
                    ? `<iframe class="rd-if" sandbox="allow-scripts" srcdoc="${esc(t)}" title="${esc(f)}"></iframe>`
                    : /^[ct]sv$/.test(ext)
                      ? csvHTML(t, ext === 'tsv' ? '\t' : ',')
                      : `<pre class="mc" data-lang="${esc(ext)}"><code>${esc(t)}</code></pre>`;
    setHTML(
      p,
      `<div class="rd-hd"><span class="rd-f">${fileIcon(f)}${esc(f)}</span><span class="rd-b">${t && !/^(svg|html?)$/.test(ext) ? `<button class="btn icon" data-copy="file" title="复制">${icon('copy')}</button>` : ''}${at ? `<button class="btn icon" data-ndl="${esc(at.id)}" data-id="${c.id}" title="下载">${icon('dl')}</button>` : app.live ? `<button class="btn icon" data-lvopen="show" title="在文件夹中显示">${icon('project')}</button><button class="btn icon" data-lvopen="open" title="打开" data-why="使用本机程序打开">${icon('open')}</button>` : ''}</span></div>` +
        `<button class="rd-from" data-focus="${c.id}">${av(c.by, true)}${icon(kindInfo(c)[0])}${esc(shortT(c.title || mdPlain(c.text), 20))}<time>${fmtWhen(c.upd || c.at)}</time></button>${body}`,
    );
    if (p._doc !== ui.doc.id + f) {
      p.scrollTop = 0;
      p._doc = ui.doc.id + f;
    }
  });
}

/* 表格文件：摆成表，数字靠右；太长只摆前面 */
function csvHTML(t, sep) {
  const R = [[]];
  let s = '',
    q = false;
  for (let i = 0; i < t.length && R.length < 5e4; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          s += '"';
          i++;
        } else q = false;
      } else s += c;
    } else if (c === '"' && !s) q = true;
    else if (c === sep) {
      R[R.length - 1].push(s);
      s = '';
    } else if (c === '\n') {
      R[R.length - 1].push(s.replace(/\r$/, ''));
      s = '';
      R.push([]);
    } else s += c;
  }
  R[R.length - 1].push(s);
  const L = R.filter((x) => x.some((y) => y.trim())),
    hd = (L.shift() || []).map((x) => x.replace(/^\uFEFF/, '')),
    W = Math.min(30, Math.max(hd.length, ...L.slice(0, 50).map((x) => x.length))),
    B1 = L.slice(0, 300),
    isN = (i) => {
      const V1 = B1.map((x) => (x[i] || '').trim()).filter(Boolean);
      return V1.length > 0 && V1.filter((x) => /^[-+¥$€£]?\s?[\d,]*\.?\d+\s?%?$/.test(x)).length > V1.length * 0.8;
    },
    N = Array.from({ length: W }, (_, i) => isN(i)),
    cell = (x, k) =>
      Array.from(
        { length: W },
        (_, i) => `<${k}${N[i] ? ' style="text-align:right"' : ''}>${esc(x[i] || '')}</${k}>`,
      ).join('');
  return `<div class="md"><div class="mt-w"><table><thead><tr>${cell(hd, 'th')}</tr></thead><tbody>${B1.map((x) => `<tr>${cell(x, 'td')}</tr>`).join('')}</tbody></table></div></div>${L.length > 300 ? `<p class="nt">仅显示前 300 行，共 ${L.length.toLocaleString()} 行</p>` : ''}`;
}

export function copyDoc(k) {
  const t =
    k === 'file'
      ? inDoc(() => {
          const c = ui.doc && board.view.cards[ui.doc.id],
            at = docM(c);
          return (
            c && (at ? noteDoc(at).text : app.live ? liveDoc(board, c, ui.doc.i).text : docOf(c, c.files[ui.doc.i]))
          );
        })
      : agentSummary(board.view);
  if (!t) return;
  navigator.clipboard
    ? navigator.clipboard.writeText(t).then(
        () => say('已复制'),
        () => say('复制失败'),
      )
    : say('复制失败');
}
