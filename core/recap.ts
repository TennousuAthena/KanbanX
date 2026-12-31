import { downOf } from './calls.ts';
import { agentOff, oneLine, what } from './cards.ts';
import { app, board, inBoard, nameOf } from './context.ts';
import { isAsk, openTask } from './graph.ts';
import { project } from './log.ts';
import { stanceOf } from './lookup.ts';
import { mdPlain } from './md.ts';
import { LOOK, STANCE } from './stance.ts';
import { isTask } from './state.ts';
import { firstSay, TELL } from './tells.ts';
import { fmtSpan, fmtThen, HOUR, MIN } from './time.ts';
import { shortT } from './util.ts';

/* ---------- 你做过什么，说成一句人话 ---------- */
function mineSay(e) {
  if (e.by !== 'user') return null;
  const n = (id) => {
      const c = board.state.cards[id];
      return `「${c ? what(c) : shortT(board.state.names[id] || '', 12)}」`;
    },
    p = e.patch || {},
    id = e.id || (e.card && e.card.id);
  let t = '';
  if (e.type === 'place') {
    const c = e.card,
      x = `「${shortT(c.short || c.title || mdPlain(c.text), 14)}」`;
    t = {
      goal: '设定目标',
      constraint: '新增约束',
      decision: '决定',
      note: '新增便签',
      plan: c.agent && board.agentIds.includes(c.agent) ? `向${nameOf(c.agent)}分配` : '新增任务',
    }[c.kind];
    if (!t) return null;
    t += c.kind === 'goal' ? '' : x;
  } else if (e.type === 'update') {
    const k = {
      answer: '决定',
      confirm: '确认',
      reject: '否决',
      ok: '认可',
      pause: '暂停',
      resume: '继续',
      redo: '要求重做',
      retry: '重试',
      nudge: '催办',
      park: '搁置',
      unpark: '恢复',
      gave: '提供',
    }[e.op];
    if (!k) return null;
    t = k + (e.op === 'answer' && p.title ? `「${shortT(p.title, 16)}」` : n(id));
  } else if (e.type === 'edit') t = '修改' + n(id);
  else if (e.type === 'comment') {
    const x = board.state.threads[e.tid];
    t = `评论“${shortT(oneLine(e.text, 40), 18)}”`;
    return { t, at: e.t, id: x && x.card };
  } else if (e.type === 'lane' && 'paused' in p) t = (p.paused ? '暂停' : '恢复') + nameOf(e.lane);
  else if (e.type === 'relane') t = `将${n(id)}转交给${nameOf(e.lane)}`;
  else if (e.type === 'stance' && e.v) t = `关注级别调整为${STANCE[e.v][0]}`;
  return t ? { t, at: e.t, id } : null;
}

export function myLast(n, from = 0, upto = board.log.length - 1) {
  const out = [],
    seen = new Set();
  for (let i = upto; i >= 0 && out.length < n; i--) {
    const e = board.log[i];
    if (e.t < from) break;
    const x = mineSay(e);
    if (!x || seen.has(x.t)) continue;
    seen.add(x.t);
    out.push(x);
  }
  return out;
}

/* ---------- 你走后变了什么：拿走的那一刻和现在比 ---------- */
export function looked(c) {
  // 这张卡在你眼里是什么样，三四个字
  if (c.kind === 'activity')
    return c.status === 'done'
      ? `已完成${c.doneLine ? '，' + oneLine(c.doneLine, 18) : ''}`
      : c.status === 'failed'
        ? '出错'
        : c.ext
          ? '等待外部'
          : c.status === 'waiting'
            ? '等待决策'
            : c.status === 'paused'
              ? '已暂停'
              : c.quietAt
                ? '无进展'
                : `进行中 ${Math.round((c.progress || 0) * 100)}%`;
  if (c.kind === 'plan') return c.parked ? '已搁置' : '待开始';
  if (c.kind === 'question') return c.need ? '待提供' : '待决策';
  if (c.kind === 'decision') return c.status === 'superseded' ? '已作废' : '已决定';
  if (c.kind === 'assumption')
    return c.status === 'open' ? '暂按假设执行' : c.status === 'rejected' ? '已否决' : '已确认';
  if (c.kind === 'result') return c.stale ? '待重做' : c.review === 'ok' ? '已认可' : '新结果';
  return '';
}

/* agent 替你记的“你说过”：你没点头之前，标出来问一声 */
export const heard = (c) =>
  ['decision', 'constraint'].includes(c.kind) &&
  c.owner === 'user' &&
  board.agentIds.includes(c.by) &&
  !c.ask &&
  c.answer === undefined &&
  !c.okd &&
  c.status !== 'superseded'; // 你在页面上亲自选的不算，那是你点的

export const byAgent = (c) => board.agentIds.includes(c.owner || c.by);

export const ownCall = (c) => c.kind === 'decision' && c.status !== 'superseded' && byAgent(c); // 它自己定的，没经过你

export function diffSince(k) {
  const was = project(k),
    rows = [],
    by = {},
    told = Object.values(board.state.tells).filter(
      (n) => n.at > (board.log[k] ? board.log[k].t : 0) && n.st !== 'mute',
    );
  for (const id in board.state.cards) {
    const c = board.state.cards[id],
      o = was.cards[id];
    if (!c.hist.some((i) => i > k && board.log[i] && board.log[i].by !== 'user')) continue;
    const a = o ? looked(o) : '',
      z = looked(c),
      t = c.kind === 'activity' && c.status === 'done' ? c.finished || c.upd : o ? c.upd : c.at;
    let w = 0,
      bad = 0;
    if (ownCall(c) && !(o && ownCall(o))) {
      w = 95;
      bad = 1;
    } else if (o && c.kind === 'decision' && c.status === 'superseded' && o.status !== 'superseded') w = 92;
    else if (c.status === 'failed' && !(o && o.status === 'failed')) {
      w = 90;
      bad = 1;
    } else if (isAsk(c) && !o) {
      w = 86;
      bad = 1;
    } else if (c.quietAt && !(o && o.quietAt)) {
      w = 80;
      bad = 1;
    } else if (c.kind === 'result' && c.stale && !(o && o.stale)) w = 74;
    else if (c.kind === 'assumption' && !o) w = 72;
    else if (c.kind === 'result' && (!o || (c.rev || 1) > (o.rev || 1))) w = 70;
    else if (c.kind === 'activity' && c.status === 'done' && !(o && o.status === 'done')) w = 55;
    else if (o && o.kind !== c.kind) w = 34;
    else if (o && o.status !== c.status) w = 30;
    else if (!o) w = 24;
    else if (o.kind === 'activity' && a !== z) w = 12;
    const n = told.filter((x) => x.card === id).sort((x, y) => y.at - x.at)[0],
      loud = n && ['cost', 'late', 'odd', 'gone', 'clash'].includes(n.k);
    if (n) {
      w = Math.max(w, loud ? 88 : 66);
      bad = bad || (loud && w === 88 ? 1 : 0);
    }
    if (w < 12) continue;
    rows.push({
      id,
      a,
      z:
        ownCall(c) && !o
          ? '代为决策'
          : isAsk(c) && !o
            ? '新问题，' + z
            : n && (w === 88 || w === 66)
              ? `${TELL[n.k][0]}：${oneLine(firstSay(mdPlain(n.text))[0].replace(/。$/, ''), 22)}`
              : z || (o ? '已修改' : c.kind === 'note' ? '新增便签' : '新增'),
      w,
      t,
      bad,
      fresh: !o,
    });
    if (w >= 20) by[id] = { a, z, fresh: !o };
  }
  rows.sort((x, y) => y.w - x.w || y.t - x.t);
  return { was, rows, by, n: rows.filter((r) => r.w >= 20).length };
}

/* 你和这块看板现在是什么关系：多久没看、变了几处、该不该看了 */
export function relOf(b) {
  const key = b.log && b !== board ? b.log.length : board.log.length,
    min = Math.floor(Date.now() / 30000),
    here = b === board && !app.inBack && app.mode === 'board',
    c = b.rl;
  if (c && c.key === key && c.min === min && c.m === b.mark && c.here === here) return c;
  return (b.rl = inBoard(b, () => {
    const m = b.mark,
      t = m ? m.t : b.seen || 0,
      gone = t ? Date.now() - t : 0,
      dn = downOf(board.state),
      k = m ? Math.min(m.k, board.log.length - 1) : t ? board.log.reduce((a, e, i) => (e.t <= t ? i : a), 0) : -1,
      updates = t && !here && gone > 5 * MIN ? diffSince(k) : null;
    return {
      key,
      min,
      m,
      t,
      here,
      gone: here ? 0 : gone,
      n: updates?.n ?? 0,
      updatedCards: updates ? new Set(Object.keys(updates.by)) : null,
      k,
      st: stanceOf(board.state),
      down: dn || null,
      late: !here && !!t && !dn && gone > LOOK[stanceOf(board.state)],
    };
  }));
}

/* 有什么更新、上次什么时候看的：只陈述，不评价。人很忙，隔多久看都正常 */
export const updZh = (r, sep = ' · ') =>
  [r.n ? `${r.n} 处更新` : '', `上次查看 ${fmtSpan(r.gone)}前`].filter(Boolean).join(sep);

export const remindZh = (w) => w + (/\d$/.test(w) ? ' ' : '') + '提醒';

export const zhPad = (s) => (/^[\dA-Za-z]/.test(s) ? ' ' : '') + s + (/[\dA-Za-z]$/.test(s) ? ' ' : ''); // 夹在汉字里的数字和字母，两边空一格

/* 墙上看板名字下面那一行 */
export function relLine1(b) {
  const r = relOf(b),
    nm = r.m && r.m.id && inBoard(b, () => (board.state.cards[r.m.id] ? what(board.state.cards[r.m.id]) : ''));
  if (r.down) return ['dn', 'park', `已搁置，${remindZh(fmtThen(r.down.at, true))}`];
  if ((r.late || r.gone > HOUR) && r.n) return [r.late ? 'late' : '', 'history', updZh(r)];
  if (nm) return ['', 'here', `上次位置：「${nm}」`];
  return r.late ? ['', 'history', updZh(r)] : null;
}

/* 你还没去看过的看板，写一句它现在怎么样 */
export const nowLine = (b) =>
  inBoard(b, () => {
    const T = Object.values(board.state.cards).filter(isTask),
      run = T.filter((c) => c.kind === 'activity' && c.status === 'running' && !c.quietAt && !agentOff(c)),
      open = T.filter(openTask);
    return run.length
      ? ['', 'activity', `进行中：「${what(run[0])}」${run.length > 1 ? `等 ${run.length} 项` : ''}`, 1]
      : !T.length
        ? null
        : open.length
          ? ['', 'plan', `${open.length} 项未完成`, 1]
          : ['', 'done', `${T.length} 项已全部完成`, 1];
  });
