/* 每种动作的图标，历史和调用记录里用 */
const OP_IC = {
  answer: 'decision',
  confirm: 'check',
  reject: 'x',
  ok: 'check',
  pause: 'pause',
  resume: 'play',
  redo: 'again',
  stale: 'again',
  skip: 'x',
  reopen: 'undo',
  retry: 'again',
  nudge: 'play',
  park: 'park',
  unpark: 'undo',
  gave: 'need',
  came: 'play',
};

export function verbIc(e) {
  const me = e.by === 'user',
    p = e.patch || {};
  switch (e.type) {
    case 'place':
      return !me && ['question', 'result', 'assumption'].includes(e.card.kind) ? e.card.kind : 'plus';
    case 'edit':
      return p.kind ? 'convert' : 'edit';
    case 'update':
      return me
        ? OP_IC[e.op] || 'edit'
        : p.impact
          ? 'warn'
          : {
              running: 'play',
              waiting: 'question',
              blocked: 'wait',
              done: 'done',
              paused: 'pause',
              failed: 'failed',
              superseded: '取代',
              active: 'undo',
              confirmed: 'check',
            }[p.status] || 'activity';
    case 'suggestion':
      return e.ok ? 'check' : 'x';
    case 'lane':
      return 'paused' in p ? (p.paused ? 'pause' : 'play') : 'edit';
    case 'thread':
      return p.gone ? 'trash' : p.status === 'open' ? 'undo' : 'check';
  }
  if (e.type === 'tell') return e.k;
  return (
    {
      stance: 'policy',
      call: 'later',
      called: 'check',
      okd: 'check2',
      crit: 'crit',
      told: 'seen',
      policy: 'policy',
      ack: 'seen',
      suggest: 'suggest',
      relane: 'send',
      move: 'drag',
      link: 'rel',
      relink: 'flip',
      unlink: 'unlink',
      comment: 'comment',
      remove: 'trash',
      restore: 'undo',
    }[e.type] || 'info'
  );
}
