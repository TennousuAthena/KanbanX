import Looks from './Looks.svelte';
import { board } from '../../core/context.ts';
import { LOOK_ZH, LOOKS } from '../../core/looks.ts';
import { AGENT_C } from '../../core/palette.ts';
import { did } from '../../core/undo.ts';
import { $ } from '../dom.ts';
import { openPop } from '../popover/pop.ts';
import { show } from '../ui/show.svelte.ts';
import { setAgents } from '../wall/manage.ts';
import { faceId } from './face.ts';

export type LooksView = ReturnType<typeof looksView>;
const looksView = (a) => ({
  c: board.actors[a].c as string,
  shapes: LOOKS.map((k) => ({ k, t: LOOK_ZH[k], face: faceId(k), on: k === board.actors[a].shape })),
  colors: AGENT_C as string[],
});

export function pickLook(anchor, a) {
  openPop({ key: 'look' + a, cls: 'looks', side: 'below', anchor, look: a, C: Looks, m: looksView(a) });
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
  if (board.pop && board.pop.look === a) show($('#pop'), Looks, looksView(a));
}
