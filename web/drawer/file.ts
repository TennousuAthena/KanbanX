import File from './File.svelte';
import { mdLink } from '../../core/cards.ts';
import { app, board, inBoard } from '../../core/context.ts';
import { kindInfo } from '../../core/labels.ts';
import { md, mdPlain } from '../../core/md.ts';
import { agentSummary } from '../../core/summary.ts';
import { TERM } from '../../core/terms.ts';
import { fmtWhen } from '../../core/time.ts';
import { shortT } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { liveDoc } from '../live/live.ts';
import { noteDoc } from '../notes/play.ts';
import { runOf, samples } from '../samples.ts';
import { ui } from '../state.ts';
import { show } from '../ui/show.svelte.ts';
import { say } from '../ui/toast.ts';
import { avatar, type AvatarView } from '../ui/views.ts';
import { openDrawer } from './drawer.ts';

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

export const docOf = (c, f) => {
  const own = runOf(board);
  if (own) return own.docs[f] ?? ''; // 记录没有附带原件时，不用同名示例或自动生成的报告代替
  const d = samples.docs[f];
  return typeof d === 'function' ? d(c) : d || (/\.md$/i.test(f) ? reportOf(c) : '');
};

export function openFile(id, i, b = board) {
  const c = b.view.cards[id];
  if (!c || !(c.files || [])[i]) return;
  ui.doc = { b: b.id, id, i };
  openDrawer('file');
}

export const inDoc = (fn) => (ui.doc && app.boards[ui.doc.b] ? inBoard(app.boards[ui.doc.b], fn) : fn());

/* 文件怎么看：PDF、图片、排好版的 Markdown、表格、网页、代码；打不开的写明原因 */
export type Body =
  | { k: 'pdf' | 'img' | 'svg' | 'md'; v: string }
  | { k: 'html'; v: string; archived: boolean }
  | { k: 'code'; v: string; lang: string }
  | { k: 'none'; t: string; path: string }
  | { k: 'table'; head: string[]; rows: string[][]; right: boolean[]; total: number };
export type FileView = {
  f: string;
  id: string;
  who: AvatarView;
  ic: string;
  t: string;
  at: string;
  copy: boolean;
  down: string; // 便签附件的编号，有就给下载
  local: boolean; // 真服务上的文件，能用本机程序打开
  body: Body;
} | null;

function bodyOf(f: string, t: string, L): Body {
  const ext = f.split('.').pop().toLowerCase();
  if (L && L.pdf) return { k: 'pdf', v: L.pdf + '#view=FitH' };
  if (L && !L.text)
    return L.img
      ? { k: 'img', v: L.img }
      : { k: 'none', t: L.wait ? '正在打开…' : L.err || '文件为空', path: L.path || '' };
  if (!t) return { k: 'none', t: '演示中未包含此文件的内容', path: '' };
  if (ext === 'md') return { k: 'md', v: md(t) };
  if (ext === 'svg') return { k: 'svg', v: t };
  if (/^html?$/.test(ext)) {
    if (L || !runOf(board)) return { k: 'html', v: t, archived: false };
    // 归档只含页面和内联样式。保留原件，预览时不加载未收录的脚本或连接外部服务。
    const policy = document.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'";
    const html = t.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<form\b/gi, '<form inert');
    return { k: 'html', v: html.replace(/<head\b[^>]*>/i, '$&' + policy.outerHTML), archived: true };
  }
  if (/^[ct]sv$/.test(ext)) return table(t, ext === 'tsv' ? '\t' : ',');
  return { k: 'code', v: t, lang: ext };
}

function fileView(): FileView {
  const c = ui.doc && board.view.cards[ui.doc.id],
    at = docM(c),
    f = at ? at.name || '未命名' : c && (c.files || [])[ui.doc.i];
  if (!f) return null;
  const L = at ? noteDoc(at) : app.live ? liveDoc(board, c, ui.doc.i) : null,
    t = L ? L.text || '' : docOf(c, f);
  return {
    f,
    id: c.id,
    who: avatar(c.by, true),
    ic: kindInfo(c)[0],
    t: shortT(c.title || mdPlain(c.text), 20),
    at: fmtWhen(c.upd || c.at),
    copy: !!t && !/\.(svg|html?)$/i.test(f),
    down: at ? at.id : '',
    local: !at && !!app.live,
    body: bodyOf(f, t, L),
  };
}

export function renderFile() {
  inDoc(() => {
    const p = $('#pane-file'),
      m = fileView();
    show(p, File, m);
    const key = m && [board.id, m.id, m.f].join('/');
    if (key && p._doc !== key) {
      p.scrollTop = 0;
      p._doc = key;
    }
  });
}

/* 表格文件：按引号和分隔符拆开 */
function split(t: string, sep: string) {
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
  return R.filter((x) => x.some((y) => y.trim()));
}
/* 摆成表，数字靠右；太长只摆前面 300 行 */
function table(t: string, sep: string): Body {
  const L = split(t, sep),
    hd = (L.shift() || []).map((x) => x.replace(/^\uFEFF/, '')),
    W = Math.min(30, Math.max(hd.length, ...L.slice(0, 50).map((x) => x.length))),
    top = L.slice(0, 300),
    fill = (x) => Array.from({ length: W }, (_, i) => x[i] || '');
  const right = Array.from({ length: W }, (_, i) => {
    const V = top.map((x) => (x[i] || '').trim()).filter(Boolean);
    return V.length > 0 && V.filter((x) => /^[-+¥$€£]?\s?[\d,]*\.?\d+\s?%?$/.test(x)).length > V.length * 0.8;
  });
  return { k: 'table', head: fill(hd), rows: top.map(fill), right, total: L.length };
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
