import { board } from '../../core/context.ts';
import { LOOKS, LOOK_ZH } from '../../core/looks.ts';
import { AGENT_C } from '../../core/palette.ts';
import { did } from '../../core/undo.ts';
import { $ } from '../dom.ts';
import { faceSVG } from './face.ts';
import { openPop } from '../popover/pop.ts';
import { setAgents } from '../wall/manage.ts';

/* ---------- 换形象：造型和颜色 ---------- */
function lookHTML(a) {
  const A = board.actors[a];
  return `<div class="lk-s" style="--c:${A.c}">${LOOKS.map((s) => `<button data-look="shape" data-v="${s}" class="${s === A.shape ? 'on' : ''}" title="${LOOK_ZH[s]}">${faceSVG(s)}</button>`).join('')}</div><div class="lk-c">${AGENT_C.map((c) => `<button data-look="c" data-v="${c}" class="${c === A.c ? 'on' : ''}" style="--c:${c}" title="颜色"></button>`).join('')}</div>`;
}

export function pickLook(anchor, a) {
  openPop({ key: 'look' + a, cls: 'looks', side: 'below', anchor, look: a, html: lookHTML(a) });
}

export function setLook(a, k, v) {
  const b = board,
    set = (o) =>
      setAgents(
        b,
        b.agents.map((x) => (x.id === a ? { ...x, ...o } : x)),
      ),
    was = { shape: board.actors[a].shape, c: board.actors[a].c },
    now = { ...was, [k]: v };
  if (was[k] === v) return;
  set(now);
  did(
    '更换形象',
    () => set(was),
    () => set(now),
  );
  if (board.pop && board.pop.look === a) $('#pop').innerHTML = lookHTML(a);
}
