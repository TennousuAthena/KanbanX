/* =========================================================
   真 agent 跑出来的几块看板。内容由 scripts/real.mjs 从看板服务的存档里导出到 real.json，一个字没改。
   点开先从头放一遍，看它是怎么一步步长出来的
   ========================================================= */
import RUNS from './real.json';
import { board, later, live } from '../core/context.ts';
import { emit } from '../core/log.ts';
import { stories } from '../core/make.ts';
import { clone } from '../core/util.ts';
import { togglePlay } from '../web/canvas/timeline.ts';
import { samples } from '../web/samples.ts';
import { ui } from '../web/state.ts';
import { SCENES } from './scenes.ts';

const TIMES = ['at', 'started', 'finished', 'decidedAt', 'focus', 'since', 'eta', 'quietAt', 'okd'];
/* 整段记录平移到刚刚结束 */
function shift(o, d) {
  for (const f of TIMES) if (typeof o[f] === 'number' && o[f] > 1e12) o[f] += d;
  if (o.edited) shift(o.edited, d);
  if (o.ack && o.ack.for) o.ack.for += d;
  if (o.ext) shift(o.ext, d);
}
export function addRuns() {
  const own = {};
  samples.runs = RUNS;
  for (const k in RUNS) {
    const r = RUNS[k],
      end = Math.max(...r.log.map((e) => e.t));
    own['r_' + k] = {
      name: r.name,
      icon: r.icon,
      why: r.why,
      real: 1,
      agents: r.agents.map((a) => [a.id, a.name, a.c, a.job]),
      seed() {
        const d = Date.now() - 90e3 - end;
        for (const e of clone(r.log)) {
          e.t += d;
          for (const c of [e.card, e.patch]) if (c) shift(c, d);
          emit(e);
        }
      },
      then() {
        if (board.shown1) return;
        board.shown1 = 1;
        later(() => {
          if (board.id === 'x_r_' + k && live() && !ui.playing) togglePlay();
        }, 900);
      },
    };
  }
  const rest = { ...SCENES }; // 真实的排在前面
  for (const k in SCENES) delete SCENES[k];
  Object.assign(SCENES, own, rest);
  for (const k in own) stories['x_' + k] = { script: {}, beats: {}, qa: {} };
}
