import { app, board, live, nameOf } from '../../core/context.ts';
import { LGAP } from '../../core/layout.ts';
import { emit, snapshot } from '../../core/log.ts';
import { did } from '../../core/undo.ts';
import { clamp, last, shortT, uid } from '../../core/util.ts';
import { CAM } from '../canvas/camera.ts';
import { vpRect } from '../dom.ts';
import { readerAt } from '../notes/free.ts';
import { closePop } from '../popover/pop.ts';
import { say } from '../ui/toast.ts';
import { commitEdit, startEdit } from './form.ts';

/* ---------- 新建 ---------- */
export const nearAgent = (y) => {
  if (!board.agentIds.length || y < board.laneBox[board.agentIds[0]].y - LGAP) return null;
  for (const a of board.agentIds) if (y < board.laneBox[a].y + board.laneBox[a].h + LGAP / 2) return a;
  return last(board.agentIds);
};

export function newCard(kind, w: Record<string, any> = {}) {
  if (!live() || app.mode === 'wall') return;
  if (board.edit) commitEdit();
  closePop();
  const c: Record<string, any> = {
      id: 'new',
      kind,
      by: 'user',
      at: Date.now(),
      upd: Date.now(),
      v: 1,
      hist: [],
      title: '',
      text: '',
    },
    r = vpRect();
  if (kind === 'note') {
    const z = CAM.z,
      x = w.x ?? (r.width / 2 - CAM.x) / z,
      y = w.y ?? (r.height * 0.42 - CAM.y) / z,
      into = (v, o, a, b) => (b < a ? v : (clamp(v * z + o, a, b) - o) / z); // 靠边时让便签往里挪一点，画布不动
    Object.assign(c, {
      free: true,
      x: Math.round(into(x - 113, CAM.x, 64, r.width - 66 - 300 * z)),
      y: Math.round(into(y - 30, CAM.y, 64, r.height - 66 - 170 * z)),
      z: Date.now(),
      agent: readerAt(x, y),
    });
  } else c.lane = w.lane || { constraint: 'anchor', goal: 'anchor', decision: 'decision' }[kind] || board.agentIds[0];
  if (kind === 'plan') {
    c.status = 'todo';
    c.agent = c.lane;
  }
  if (kind === 'decision') c.status = 'active';
  board.fresh = { card: c, pos: w.pos || null };
  if (board.els.new) board.els.new._ed = false; // 上一张新卡的表单还在：换成这一张的
  startEdit('new');
}

export function placeNew(n, vals) {
  const id = uid('u'),
    k = n.card.kind,
    main = vals.title || vals.text,
    { v, hist, ...base } = n.card;
  const card = { ...base, ...vals, id, short: shortT(main, 12), edited: { at: Date.now(), fields: ['new'] } };
  if (k === 'plan') {
    if ((vals.steps || []).length) card.steps = vals.steps.map((s) => ({ ...s, s: 'todo' }));
    else delete card.steps;
  }
  if (k === 'decision') card.decidedAt = Date.now();
  if (board.vis.new) board.vis[id] = { ...board.vis.new };
  emit({ type: 'place', by: 'user', card, pos: n.pos });
  let snap = null;
  did(
    `新建${shortT(main, 8)}`,
    () => {
      snap = snapshot(id);
      emit({ type: 'remove', by: 'user', id });
    },
    () => emit({ type: 'restore', by: 'user', ...snap }),
  );
  board.sel = id;
  say(k === 'plan' ? '已分配给' + nameOf(card.agent) : '已添加', true);
}
