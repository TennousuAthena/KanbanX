import { board, live } from '../../core/context.ts';
import { describe, editFields, LIST_GET, listDiff, verb } from '../../core/describe.ts';
import { FIELD_ZH, kindInfo } from '../../core/labels.ts';
import { agentOf } from '../../core/lookup.ts';
import { md } from '../../core/md.ts';
import { isTask } from '../../core/state.ts';
import { TELL } from '../../core/tells.ts';
import { threadsOf } from '../../core/threads.ts';
import { fmtDur, fmtWhen } from '../../core/time.ts';
import { kindVar } from '../canvas/minimap.ts';
import { para } from '../cards/text.ts';
import { diffOf, out, tellActs } from '../cards/view.ts';
import { $ } from '../dom.ts';
import { noteFull, strip } from '../notes/view.ts';
import { relRows } from '../popover/rel.ts';
import { WHY } from '../ui/notes.ts';
import { show } from '../ui/show.svelte.ts';
import { verbIc } from '../ui/verbs.ts';
import { avatar } from '../ui/views.ts';
import { talk } from './comments.ts';
import Detail from './Detail.svelte';

/* 一次修改改了什么：旧字划掉、新字标出 */
const changesOf = (e) =>
  editFields(e).map((f) => {
    const was = e.before && e.before[f];
    return LIST_GET[f]
      ? { f: FIELD_ZH[f] as string, t: listDiff(was, e.patch[f], LIST_GET[f]) as string }
      : { f: FIELD_ZH[f] as string, diff: diffOf(was, e.patch[f]) };
  });
/* 历史里要不要多写一句：连线、评论、挪动要，单纯的进度不要 */
const worth = (e) =>
  ['link', 'unlink', 'comment', 'relane', 'suggest'].includes(e.type) ||
  (e.type === 'update' && e.patch.progress != null && !e.patch.status);

type Row = { ic: string; t: string; k: 'md' | 'text' | 'code' | 'cmd' | 'out'; v: string };
function rowsOf(c): Row[] {
  const row = (ic: string, t: string, v, k: Row['k'] = 'md'): Row => ({
    ic,
    t,
    k,
    v: v && k === 'md' ? md(v) : v || '',
  });
  return [
    row('body', '说明', c.summary || c.body),
    row('out', '原文', c.out && 'out', 'out'),
    row('checked', '核对', c.checked),
    row('doubt', '存疑', c.doubt),
    row('crit', '标准', c.crit),
    row('why', '理由', c.why),
    row('context', '背景', c.context),
    row('mind', '注意', c.mind),
    row('rejected', '未选', (c.rejected || []).join('、'), 'text'),
    row('sub', '备注', c.sub),
    row('failed', '错误', c.error, 'code'),
    row('origin', '来自', c.origin, 'text'),
    row('created', '创建', fmtWhen(c.at), 'text'),
    row('updated', '更新', c.upd !== c.at && fmtWhen(c.upd), 'text'),
    row('used', '用时', c.finished && c.started && fmtDur(c.finished - c.started), 'text'),
    row('calls', '命令', c.tool, 'cmd'),
  ].filter((r) => r.v);
}

export type DetailView = NonNullable<ReturnType<typeof detailView>>;
function detailView(c) {
  const [ic, label] = kindInfo(c),
    on = live(),
    s = board.view,
    note = c.kind === 'note';
  return {
    id: c.id as string,
    c: kindVar(c) as string,
    ic: ic as string,
    label: label as string,
    who: avatar(isTask(c) ? agentOf(c) || c.by : c.owner || c.by, true),
    note: note ? noteFull(c) : null,
    title: note ? '' : (c.title as string),
    strip: !note && (c.media || []).length ? strip(c) : null,
    why: (WHY[label] || '') as string,
    on,
    rows: rowsOf(c),
    out: c.out ? out(c) : null,
    tech: c.detail ? md(c.detail) : '',
    steps: (c.steps || []).map((x) => ({ s: x.s as string, t: x.t as string })),
    said: Object.values<any>(s.tells)
      .filter((n) => n.card === c.id)
      .sort((a, b) => b.at - a.at)
      .map((n) => ({
        id: n.id as string,
        ic: n.k as string,
        t: TELL[n.k][0] as string,
        who: avatar(n.by, true),
        at: fmtWhen(n.at) as string,
        text: para(n.text),
        acts: n.st === 'new' && on ? tellActs(n) : null,
      })),
    rels: relRows(s, c.id, on),
    talks: threadsOf(s, c.id).map(talk),
    hist: c.hist
      .filter((i) => board.log[i] && (on || i <= board.histAt))
      .reverse()
      .map((i) => {
        const e = board.log[i];
        return {
          i: i as number,
          ic: verbIc(e) as string,
          t: verb(e) as string,
          who: avatar(e.by, true),
          at: fmtWhen(e.t) as string,
          changes: e.type === 'edit' ? changesOf(e) : [],
          d: e.type !== 'edit' && worth(e) ? (describe(e)[1] as string) : '',
        };
      }),
  };
}

export function renderDetail() {
  const c = board.sel && board.view.cards[board.sel];
  show($('#pane-detail'), Detail, c ? detailView(c) : null);
}
