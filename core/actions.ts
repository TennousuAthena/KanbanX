import { st, what } from './cards.ts';
import { app, board, later, live, nameOf } from './context.ts';
import { downstream, graphOf } from './graph.ts';
import { kindInfo } from './labels.ts';
import { act, asAgent, eid, emit, snapshot } from './log.ts';
import { agentOf } from './lookup.ts';
import { mdPlain } from './md.ts';
import { ckLines, mediaSay } from './notes.ts';
import { page } from './page.ts';
import { isTask, laneOf } from './state.ts';
import { did } from './undo.ts';
import { clone, shortT, uid } from './util.ts';

/* ---------- 保存修改 ---------- */
/* 步骤改动要和 agent 的进度合并：做完的保留，正在做的那步变了就从头做这一步 */
export function stepPatch(c, next) {
  const old = {};
  (c.steps || []).forEach((s) => {
    old[s.k] = s;
  });
  const run = c.kind === 'activity' && c.status !== 'done';
  const all = (next || []).map((n) => ({
    k: n.k,
    t: n.t,
    s: old[n.k] ? old[n.k].s : n.s === 'done' ? 'done' : 'todo',
    ...(n.u || (old[n.k] ? old[n.k].u : n.s === undefined) ? { u: 1 } : {}),
  }));
  const dn = all.filter((s) => s.s === 'done'),
    rest = all.filter((s) => s.s !== 'done').map((s, i) => ({ ...s, s: run && i === 0 ? 'run' : 'todo' }));
  const cur = (c.steps || []).find((s) => s.s === 'run'),
    frac = rest[0] && cur && rest[0].k === cur.k ? c.frac || 0 : 0,
    steps = dn.concat(rest);
  return {
    steps,
    frac,
    progress: steps.length ? +((dn.length + frac) / steps.length).toFixed(3) : 0,
    ...(run && rest[0] ? { stepNote: rest[0].t } : {}),
  };
}

export function userEdit(id, patch, label?) {
  const c = board.state.cards[id],
    nm = shortT(c.title || c.text, 8),
    before = {},
    kind = c.kind;
  if (patch.title && !patch.short) patch.short = shortT(patch.title, 12);
  if (patch.text && !('short' in patch)) patch.short = shortT(mdPlain(patch.text), 10);
  for (const k in patch) before[k] = clone(c[k] ?? null);
  const go = (p, b) => {
    const cur = board.state.cards[id];
    if (!cur) return;
    emit({ type: 'edit', by: 'user', id, patch: p.steps ? { ...p, ...stepPatch(cur, p.steps) } : p, before: b });
    syncSupersede(id);
  };
  go(patch, before);
  if (patch.title && ['decision', 'assumption', 'constraint'].includes(kind)) raiseImpact(id);
  did(
    label || `修改${nm}`,
    () => {
      go(before, patch);
      if (board.state.cards[id] && board.state.cards[id].impact) asAgent.update('board', id, { impact: null });
    },
    () => go(patch, before),
  );
}

/* ---------- 删、挪、转交、转类型 ---------- */
export function removeCard(id) {
  const c = board.state.cards[id];
  if (!c || !live()) return;
  const snap = snapshot(id),
    go = () => emit({ type: 'remove', by: 'user', id });
  if (board.sel === id) board.sel = null;
  page.closePop();
  go();
  did(`删除${shortT(c.title || c.text, 8)}`, () => emit({ type: 'restore', by: 'user', ...snap }), go);
  page.say('已删除', true);
}

export function placeNow(id) {
  const c = board.state.cards[id],
    p = laneOf(board.state, id);
  return p
    ? { lane: p.lane, before: board.state.lanes[p.lane][p.idx + 1] || null }
    : { x: c.x, y: c.y, agent: c.agent, w: c.w || null, z: c.z || null };
}

export function goTo(id, p) {
  if (board.state.cards[id])
    emit(
      p.lane
        ? {
            type: 'relane',
            by: 'user',
            id,
            lane: p.lane,
            pos: p.before ? { before: p.before } : p.after ? { after: p.after } : null,
          }
        : {
            type: 'move',
            by: 'user',
            id,
            x: p.x,
            y: p.y,
            agent: p.agent || null,
            ...('w' in p ? { w: p.w } : {}),
            ...('z' in p ? { z: p.z } : {}),
          },
    );
}

export function moveCard(id, p, label = '移动') {
  const a = placeNow(id);
  goTo(id, p);
  const b = placeNow(id);
  did(
    label,
    () => goTo(id, a),
    () => goTo(id, b),
  );
}

/* 换人做。正在做的先停下来排队，做完的步骤留着，新的人从这一步接着做 */
export function giveTo(id, a, before?) {
  const c = board.state.cards[id],
    s0 = snapshot(id),
    first =
      before === undefined
        ? (board.state.lanes[a].map((x) => board.state.cards[x]).find((x) => x.kind === 'plan' && !x.parked) || {}).id
        : before;
  emit({ type: 'relane', by: 'user', id, lane: a, pos: first ? { before: first } : null });
  if (c.kind === 'activity') act('requeue', id, requeue(board.state.cards[id]));
  const s1 = snapshot(id);
  did(
    '转交任务',
    () => emit({ type: 'restore', by: 'user', ...s0 }),
    () => emit({ type: 'restore', by: 'user', ...s1 }),
  );
  page.say('已分配给' + nameOf(a), true);
  later(() => {
    if (!page.inView(id)) page.focusCard(id);
    else page.flashCard(id);
  }, 60);
}

export const requeue = (c) => ({
  kind: 'plan',
  status: 'todo',
  started: null,
  waitFor: null,
  blockedText: null,
  quietAt: null,
  error: null,
  steps: (c.steps || []).map((s) => ({ ...s, s: s.s === 'done' ? 'done' : 'todo' })),
});

export function doFirst(id) {
  const c = board.state.cards[id],
    a = agentOf(c),
    first = board.state.lanes[a].map((x) => board.state.cards[x]).find((x) => x.kind === 'plan' && !x.parked);
  if (first && first.id === id) {
    page.say('已在最前');
    return;
  }
  moveCard(id, { lane: a, before: first && first.id }, '优先');
  page.say('已排为下一项', true);
}

/* 在自己这一行里提前、推后一位 */
export function shiftTask(id, d) {
  const c = board.state.cards[id],
    a = agentOf(c);
  if (c.kind !== 'plan' || c.parked) return;
  const q = board.state.lanes[a].filter((x) => board.state.cards[x].kind === 'plan' && !board.state.cards[x].parked),
    i = q.indexOf(id),
    j = i + d;
  if (j < 0 || j >= q.length) {
    page.say(d < 0 ? '已在最前' : '已在最后');
    return;
  }
  moveCard(id, { lane: a, before: d < 0 ? q[j] : q[j + 1] || null }, '调整顺序');
  page.say(`已调整至第 ${j + 1} 位`, true);
}

/* 先放着：不删，也不会轮到它。正在做的先停下来，做完的步骤都留着 */
export function parkTask(id, on = true) {
  const c = board.state.cards[id];
  if (!c) return;
  const s0 = snapshot(id),
    go = () =>
      act(
        on ? 'park' : 'unpark',
        id,
        on
          ? { ...(c.kind === 'activity' ? requeue(c) : { status: 'todo', blockedText: null }), parked: true }
          : { parked: null },
      );
  if (board.sel === id) board.sel = null;
  page.closePop();
  go();
  did(on ? '搁置' : '恢复', () => emit({ type: 'restore', by: 'user', ...s0 }), go);
  page.say(on ? '已搁置' : '已恢复排队', true);
  if (!on) later(() => page.focusCard(id), 60);
}

/* 外面那件事有结果了，接着做 */
export function cameTask(id) {
  const c = board.state.cards[id];
  if (!c || !c.ext) return;
  const s0 = snapshot(id),
    go = () =>
      act('came', id, { ext: null, ...(c.kind === 'activity' ? { status: 'running', focus: Date.now() } : {}) });
  go();
  did('继续', () => emit({ type: 'restore', by: 'user', ...s0 }), go);
  page.say('已继续', true);
}

/* 贴到一张卡上：便签变成那张卡上的“注意” */
export function stickNote(id, to) {
  const n = board.state.cards[id],
    c = board.state.cards[to],
    s0 = snapshot(id),
    A = n.media || [],
    t = (n.text || '').trim() || mediaSay(A),
    was = { mind: c.mind || null, ...(A.length ? { media: c.media || null } : {}) },
    now = {
      mind: c.mind ? c.mind + '\n' + t : t,
      ...(A.length ? { media: [...(c.media || []), ...A.map((m) => ({ ...m, mind: 1 }))] } : {}),
    }; // 附件跟着过去，标上是随便签来的，移除时一起走
  const put = (p, b) => emit({ type: 'edit', by: 'user', id: to, patch: p, before: b }),
    go = () => {
      put(now, was);
      emit({ type: 'remove', by: 'user', id });
    };
  go();
  did(
    '附加便签',
    () => {
      put(was, now);
      emit({ type: 'restore', by: 'user', ...s0 });
    },
    go,
  );
  page.say(`已附加至「${what(c)}」`, true);
  later(() => page.flashCard(to), 60);
}

export function unmind(id) {
  const c = board.state.cards[id],
    A = c.media,
    was = { mind: c.mind, ...(A ? { media: A } : {}) },
    now = { mind: null, ...(A ? { media: A.filter((m) => !m.mind) } : {}) },
    go = (p, b) => emit({ type: 'edit', by: 'user', id, patch: p, before: b });
  go(now, was);
  did(
    '移除便签',
    () => go(was, now),
    () => go(now, was),
  );
  page.say('已移除便签', true);
}

/* 要你给的东西：一项一项打勾，或者一次都给了 */
export function gotItem(id, i) {
  const c = board.state.cards[id],
    go = (v) =>
      act('tick', id, {
        need: { items: board.state.cards[id].need.items.map((x, j) => (j === i ? { ...x, ok: v } : x)) },
      }),
    was = !!c.need.items[i].ok;
  go(!was);
  did(
    '更新清单',
    () => go(was),
    () => go(!was),
  );
  if (board.state.cards[id].need.items.every((x) => x.ok)) gaveNeed(id);
}

export function gaveNeed(id) {
  const c = board.state.cards[id],
    s0 = snapshot(id),
    held = (graphOf(board.state).held[id] || []).slice();
  const go = () => {
    act('gave', id, {
      kind: 'activity',
      status: 'done',
      short: c.need.done || c.short,
      title: c.need.done || c.title,
      doneLine: '由你提供',
      finished: Date.now(),
      progress: 1,
      need: { items: c.need.items.map((x) => ({ ...x, ok: true })) },
    });
    for (const b of held)
      if (board.state.edges[eid(id, b)]) {
        asAgent.unlink('board', id, b);
        asAgent.link('board', id, b, '依据');
      }
  };
  if (board.sel === id) board.sel = null;
  go();
  did(
    '提供材料',
    () => {
      emit({ type: 'restore', by: 'user', ...s0 });
      for (const b of held)
        if (board.state.cards[b] && c.blocks && c.blocks.includes(b) && board.state.cards[b].status === 'running')
          asAgent.update(c.by, b, { status: 'waiting', waitFor: id });
    },
    go,
  );
  page.say(held.length ? `已提供，${held.length} 项任务可继续` : '已提供', true);
}

/* 便签的字拆成标题和其余：第一行是标题，太长就到第一个停顿。转成任务时，待办项就是步骤 */
function noteParts(c, kind) {
  const L = (c.text || '').trim().split('\n'),
    at = kind === 'plan' ? ckLines(L.join('\n')).at : [],
    steps = at.map((i) => ({ k: uid('s'), t: mdPlain(L[i].trim()), s: /\[[xX]\]/.test(L[i]) ? 'done' : 'todo' })),
    M = L.filter((_, i) => !at.includes(i)),
    i0 = M.findIndex((l) => mdPlain(l)),
    h = i0 < 0 ? '' : mdPlain(M[i0]);
  if (!h)
    return {
      head:
        steps.length > 1
          ? `${shortT(steps[0].t, 20)}等 ${steps.length} 项`
          : steps.length
            ? steps[0].t
            : mediaSay(c.media) || '未命名',
      rest: '',
      steps: steps.length > 1 ? steps : [],
    };
  const cut = h.search(/[。；，,;]/),
    long = h.length > 16 && cut > 3;
  return {
    head: long ? h.slice(0, cut) : h,
    rest: [
      long ? h.slice(cut + 1).trim() : '',
      M.slice(i0 + 1)
        .join('\n')
        .trim(),
    ]
      .filter(Boolean)
      .join('\n'),
    steps,
  };
}

export function convertNote(id, kind, to?) {
  const c = board.state.cards[id],
    s0 = snapshot(id),
    lane =
      to || (kind === 'constraint' ? 'anchor' : kind === 'decision' ? 'decision' : agentOf(c) || board.agentIds[0]),
    { head, rest, steps } = noteParts(c, kind);
  const patch = {
    kind,
    title: head,
    short: shortT(head, 12),
    text: '',
    [kind === 'plan' ? 'sub' : 'why']: rest,
    ...(steps.length ? { steps } : {}),
    status: { plan: 'todo', decision: 'active' }[kind] || null,
    ack: null,
    tone: null,
    w: null,
  };
  emit({ type: 'edit', by: 'user', id, patch, before: { title: null } });
  emit({ type: 'relane', by: 'user', id, lane });
  const s1 = snapshot(id);
  did(
    '转换类型',
    () => emit({ type: 'restore', by: 'user', ...s0 }),
    () => emit({ type: 'restore', by: 'user', ...s1 }),
  );
  page.say('已转为' + kindInfo(board.state.cards[id])[1], true);
  later(() => (page.inView(id) ? page.flashCard(id) : page.focusCard(id)), 60);
}

export function copyCard(id) {
  const c = board.state.cards[id],
    n = uid('u'),
    task = isTask(c),
    p = laneOf(board.state, id);
  const card = {
    id: n,
    kind: task ? 'plan' : c.kind,
    title: c.title,
    text: c.text,
    why: c.why,
    sub: c.sub,
    short: c.short,
    status: task ? 'todo' : c.status,
    agent: c.agent,
    edited: { at: Date.now(), fields: ['new'] },
    ...(c.media ? { media: clone(c.media) } : {}),
    ...(c.tone ? { tone: c.tone } : {}),
    ...(c.w ? { w: c.w } : {}),
    ...(c.steps ? { steps: c.steps.map((s) => ({ k: uid('s'), t: s.t, s: 'todo' })) } : {}),
    ...(p ? { lane: p.lane } : { free: true, x: c.x + 36, y: c.y + 36 }),
  };
  emit({ type: 'place', by: 'user', card, pos: { after: id } });
  let snap = null;
  did(
    '复制',
    () => {
      snap = snapshot(n);
      emit({ type: 'remove', by: 'user', id: n });
    },
    () => emit({ type: 'restore', by: 'user', ...snap }),
  );
  board.sel = n;
  page.say('已复制', true);
}

/* ---------- 暂停、继续、重做 ---------- */
export function pauseTask(id) {
  const was = board.state.cards[id].status,
    go = () => act('pause', id, { status: 'paused', was });
  go();
  did('暂停', () => act('resume', id, { status: was }), go);
  page.say('已暂停', true);
}

export function resumeTask(id) {
  const was = board.state.cards[id].was || 'running',
    go = () => act('resume', id, { status: was, focus: Date.now() });
  go();
  did('继续', () => act('pause', id, { status: 'paused', was }), go);
}

export function pauseAgent(k) {
  const to = !board.state.meta[k].paused,
    go = (v) => emit({ type: 'lane', by: 'user', lane: k, patch: { paused: v } });
  go(to);
  did(
    (to ? '暂停' : '继续') + nameOf(k),
    () => go(!to),
    () => go(to),
  );
  page.say(nameOf(k) + (to ? '已暂停' : '已继续'), true);
}

/* 出错的任务：再试、跳过卡住的那一步，或者告诉它换个做法 */
export function retryTask(id, v) {
  const c = board.state.cards[id];
  if (!c || c.status !== 'failed') return;
  const s0 = snapshot(id),
    steps = clone(c.steps || []),
    i = steps.findIndex((s) => s.s === 'fail' || s.s === 'run');
  if (i >= 0) {
    if (v === 'skip') {
      steps[i].s = 'done';
      steps[i].skip = 1;
      const n = steps.find((s) => s.s === 'todo');
      if (n) n.s = 'run';
    } else steps[i].s = 'run';
  }
  const cur = steps.find((s) => s.s === 'run'),
    go = () =>
      act('retry', id, {
        status: 'running',
        steps,
        frac: 0,
        error: null,
        again: (c.again || 0) + 1,
        focus: Date.now(),
        ...(cur ? { stepNote: cur.t } : {}),
      });
  go();
  did(v === 'skip' ? '跳过' : '重试', () => emit({ type: 'restore', by: 'user', ...s0 }), go);
  page.say(v === 'skip' ? '已跳过' : '已安排重试', true);
}

/* 半天没动静的任务：催一下接着做，或者从这一步重来 */
export function nudgeTask(id, v) {
  const c = board.state.cards[id];
  if (!c || !c.quietAt) return;
  const s0 = snapshot(id),
    go = () => act('nudge', id, { quietAt: null, focus: Date.now(), ...(v === 'again' ? { frac: 0 } : {}) });
  go();
  did('催办', () => emit({ type: 'restore', by: 'user', ...s0 }), go);
  page.say(v === 'again' ? '已从此步骤重新执行' : '已催办', true);
}

function redoCards(ids) {
  ids = ids.filter((id) => board.state.cards[id]);
  const snaps = ids.map(snapshot);
  const go = () => {
    for (const id of ids) {
      const c = board.state.cards[id];
      if (!c) continue;
      if (c.kind === 'result') act('stale', id, { stale: true, review: null });
      else if (isTask(c))
        act('redo', id, {
          kind: 'plan',
          status: 'todo',
          redo: (c.redo || 0) + 1,
          frac: 0,
          progress: 0,
          doneLine: null,
          doneWarn: false,
          started: null,
          finished: null,
          blockedText: null,
          waitFor: null,
          metric: null,
          ...remake(c),
        });
    }
  };
  go();
  did('重做', () => snaps.forEach((s) => emit({ type: 'restore', by: 'user', ...s })), go);
  page.say('已安排重做', true);
}

export const redoTask = (id) =>
  redoCards([
    id,
    ...Object.values(board.state.edges)
      .filter((e) => e.from === id && e.rel === '产出')
      .map((e) => e.to),
  ]);

/* ---------- 拍板与改主意 ---------- */
/* 回答问题：问题卡就地变成决策卡，白板再把它归进“决策”那条线 */
export function answerQ(qid, i, t, text?) {
  const q = board.state.cards[qid],
    o = i >= 0 ? q.options[i] : { label: text, why: '自行填写' };
  act(
    'answer',
    qid,
    {
      kind: 'decision',
      status: 'active',
      answer: i,
      owner: 'user',
      ask: q.title,
      title: o.decision || o.label,
      short: o.short || shortT(o.decision || o.label, 12),
      why: o.why || o.detail || '',
      rejected: q.options.filter((_, j) => j !== i).map((x) => x.label),
      origin: nameOf(q.by) + '提问',
      decidedAt: t || Date.now(),
    },
    t,
  );
}

export function fileQ(qid, t?) {
  const q = board.state.cards[qid];
  for (const b of q.blocks || []) {
    asAgent.unlink('board', qid, b, t);
    asAgent.link('board', qid, b, '影响', t);
  }
  asAgent.file('board', qid, 'decision', null, t);
  syncSupersede(qid, t);
}

/* 选项里写明会推翻哪条旧决策：选中就划掉旧的，改主意就恢复 */
function syncSupersede(id, t?) {
  const c = board.state.cards[id];
  if (!c || c.kind !== 'decision' || !c.options) return;
  const ch = c.options[c.answer];
  for (const o of new Set<string>(c.options.map((x) => x.supersedes).filter(Boolean))) {
    const x = board.state.cards[o];
    if (!x) continue;
    const want = ch ? ch.supersedes === o : c.options.every((y) => y.supersedes === o),
      is = x.status === 'superseded' && x.supersededBy === id;
    if (want && !is) {
      asAgent.update('board', o, { status: 'superseded', supersededBy: id }, t);
      asAgent.link('board', id, o, '取代', t);
    }
    if (!want && is) {
      asAgent.update('board', o, { status: 'active', supersededBy: null }, t);
      asAgent.unlink('board', id, o, t);
    }
  }
}

export function userAnswer(qid, i, text?) {
  const q = board.state.cards[qid];
  if (!q || q.kind !== 'question') return;
  const s0 = snapshot(qid),
    olds = [...new Set(q.options.map((o) => o.supersedes).filter((o) => o && board.state.cards[o]))].map(snapshot),
    other = (q.blocks || [])[0];
  page.leaveForm();
  board.sel = null;
  answerQ(qid, i, null, text);
  const file = () => {
    const c = board.state.cards[qid];
    if (c && c.kind === 'decision' && c.lane !== 'decision') {
      board.slow[qid] = performance.now() + 2400;
      fileQ(qid);
      return true;
    }
  };
  later(() => {
    if (!file()) return;
    // 镜头跟一下：同时看到归档的决策和被它放行的那张卡
    later(() => {
      const a = board.pos[qid],
        b = board.pos[other] || a;
      if (!a || board.edit || board.pop || app.inBack || app.mode === 'wall') return;
      page.showBoth(qid, other);
      later(() => page.flashCard(qid), 850);
    }, 120);
  }, 800);
  did(
    '决策',
    () => {
      // 因为这个决定才冒出来的任务一起收回
      for (const e of Object.values(board.state.edges).filter((e) => e.from === qid && e.rel === '影响'))
        if (!(q.blocks || []).includes(e.to)) emit({ type: 'remove', by: 'board', id: e.to, forget: true });
      emit({ type: 'restore', by: 'user', ...s0 });
      olds.forEach((s) => emit({ type: 'restore', by: 'user', ...s }));
      for (const b of q.blocks || [])
        if (board.state.cards[b] && board.state.cards[b].status === 'running')
          asAgent.update(q.by, b, { status: 'waiting', waitFor: qid });
    },
    () => {
      answerQ(qid, i, null, text);
      file();
    },
  );
}

export const recOf = (c) =>
  Math.max(
    0,
    c.options.findIndex((o) => o.rec),
  );

export function rechoose(id, i, text?) {
  const c = board.state.cards[id];
  page.closePop();
  if (i >= 0 && i === c.answer) return;
  const o = i >= 0 ? c.options[i] : { label: text, why: '自行填写' };
  userEdit(
    id,
    {
      title: o.decision || o.label,
      short: o.short || shortT(o.decision || o.label, 12),
      why: o.why || o.detail || '',
      rejected: c.options.filter((_, j) => j !== i).map((x) => x.label),
      answer: i,
    },
    '更改决定',
  );
  page.say('已修改', true);
}

/* 前提变了：找出后面受影响的卡，放到这张卡上问你要不要重做 */
export function raiseImpact(id) {
  const ids = downstream(board.state, id);
  if (ids.length) asAgent.update('board', id, { impact: { ids, at: Date.now() } });
}

export function resolveImpact(id, v) {
  const ids = board.state.cards[id].impact.ids;
  act(v === 'redo' ? 'redo' : 'skip', id, { impact: null });
  if (v === 'redo') redoCards(ids);
}

/* ---------- 假设、结果、建议 ---------- */
export function userAssume(id, ok) {
  const c = board.state.cards[id];
  if (!c || c.status !== 'open') return;
  const go = () => act(ok ? 'confirm' : 'reject', id, { status: ok ? 'confirmed' : 'rejected' });
  go();
  did(ok ? '确认' : '否决', () => act('reopen', id, { status: 'open' }), go);
  if (ok) page.say('已确认', true);
  else {
    if (!page.inView(id)) page.focusCard(id, false, 120);
    page.openThread({ card: id, ph: '如何调整？' });
  }
}

export function userReview(id, v) {
  const c = board.state.cards[id];
  if (!c) return;
  if (v === 'ask') {
    page.openChat({ ctx: [id] });
    return;
  }
  const go = () => act('ok', id, { review: 'ok' });
  go();
  did('认可', () => act('reopen', id, { review: 'pending' }), go);
  page.say('已认可', true);
}

export function userSuggest(id, ok) {
  const s0 = snapshot(id),
    go = () => emit({ type: 'suggestion', by: 'user', id, ok });
  go();
  const s1 = snapshot(id);
  did(
    ok ? '采纳' : '忽略',
    () => emit({ type: 'restore', by: 'user', ...s0 }),
    () => emit({ type: 'restore', by: 'user', ...s1 }),
  );
  page.say(ok ? '已采纳' : '已忽略', true);
}

/* ---------- 关系 ---------- */
export const RELS = [
  ['依赖', '依赖'],
  ['影响', '遵循'],
  ['依据', '参考'],
  ['产出', '产出'],
  ['补充', '补充'],
  ['取代', '取代'],
];

export function userLink(a, b, rel) {
  const id = eid(a, b),
    old = board.state.edges[id] && board.state.edges[id].rel;
  if (old === rel) return id;
  const go = () => emit({ type: 'link', by: 'user', id, from: a, to: b, rel });
  go();
  did(
    '添加关联',
    () =>
      old
        ? emit({ type: 'link', by: 'user', id, from: a, to: b, rel: old })
        : emit({ type: 'unlink', by: 'user', id, from: a, to: b }),
    go,
  );
  return id;
}

export function userUnlink(id) {
  const x = clone(board.state.edges[id]);
  if (!x) return;
  const go = () => emit({ type: 'unlink', by: 'user', id, from: x.from, to: x.to });
  go();
  did('解除关联', () => emit({ type: 'link', by: 'user', id, from: x.from, to: x.to, rel: x.rel }), go);
  page.say('已解除关联', true);
}

/* 前提变了要重做：按新的前提重新列步骤 */
function remake(c) {
  const sc = board.script[c.id] || {},
    m = sc.make ? sc.make() : null;
  if (sc.make && !m) return { kind: 'activity', status: 'done', doneLine: '无需执行', steps: [] };
  const steps = m ? st(m.steps) : (c.steps || []).map((s) => ({ ...s, s: 'todo' })),
    keep = sc.keep || 0;
  steps.forEach((s, i) => {
    s.s = i < keep ? 'done' : 'todo';
  });
  return { steps, progress: steps.length ? keep / steps.length : 0, ...(m ? { title: m.title, short: m.short } : {}) };
}
