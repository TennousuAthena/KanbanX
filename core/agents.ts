import { what } from './cards.ts';
import { board } from './context.ts';
import { extText } from './graph.ts';
import { agentOf, idxOf } from './lookup.ts';
import type { State } from './types.ts';

export function agentState(s: State, a) {
  const ix = idxOf(s);
  const cached = ix.agentStates.get(a);
  if (cached) return cached;
  let run = null,
    n = 0,
    wait = null,
    blk = null,
    fin = null,
    pz = null,
    bad = null,
    ext = null,
    hasPlan = false;
  const list = ix.cardsByAgent.get(a) || [];
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.kind === 'activity') {
      if (c.status === 'running') {
        n++;
        if (!run || (c.focus || c.started || 0) > (run.focus || run.started || 0)) run = c;
      } else if (c.ext && c.status !== 'done') ext = c;
      else if (c.status === 'paused') pz = c;
      else if (c.status === 'failed' && (!bad || c.upd > bad.upd)) bad = c;
    } else if (c.kind === 'question' && c.status === 'open') wait = c;
    else if (c.kind === 'plan' && !c.parked) {
      hasPlan = true;
      if (c.status === 'blocked') blk = blk || c;
    } else if (c.kind === 'result' && c.by === a && (!fin || c.at > fin.at)) fin = c;
  }
  let res;
  if (run && run.quietAt && !(s.meta[a] && s.meta[a].paused))
    res = { state: 'stuck', card: run.id, text: `${what(run)} · 无进展` };
  else if (s.meta[a] && s.meta[a].paused)
    res = { state: 'off', card: (run || wait || blk || fin || {}).id, text: run ? what(run) : '' };
  else if (run) res = { state: 'run', card: run.id, text: `${what(run)} · ${run.stepNote || '开始'}`, more: n - 1 };
  else if (wait) res = { state: 'wait', card: wait.id, text: wait.short || wait.title };
  else if (bad) res = { state: 'fail', card: bad.id, text: what(bad) };
  else if (ext) res = { state: 'ext', card: ext.id, text: extText(ext.ext) };
  else if (blk) res = { state: 'blocked', card: blk.id, text: blk.blockedText };
  else if (ix.over && hasPlan) {
    const p = ix.unread.find((c) => c.by === a || agentOf(c) === a) || ix.unread[0];
    res = p
      ? { state: 'wait', card: p.id, text: '有结果待查看' }
      : { state: 'idle', card: pz ? pz.id : fin ? fin.id : null, text: '' };
  } else res = { state: 'idle', card: pz ? pz.id : fin ? fin.id : null, text: '' };
  ix.agentStates.set(a, res);
  return res;
}

export const agentNow = (a) => {
  if (board.agentCache.n !== board.log.length) board.agentCache = { n: board.log.length, m: {} };
  return board.agentCache.m[a] || (board.agentCache.m[a] = agentState(board.state, a));
};
