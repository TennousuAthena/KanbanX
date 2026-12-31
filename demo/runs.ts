/* 测试任务和用户反馈由脚本提供。Agent 的事件、时间和文件均来自导出的运行记录。 */
import { app, board, inBoard, live } from '../core/context.ts';
import { setRead } from '../core/log.ts';
import { makeBoard, stories } from '../core/make.ts';
import { clone } from '../core/util.ts';
import { togglePlay } from '../web/canvas/timeline.ts';
import { samples } from '../web/samples.ts';
import { ui } from '../web/state.ts';
import RUNS from './real.json';
import { SCENES } from './scenes.ts';

// 使用导出时的编号，同名文件（例如两次记账的月报）始终跟随各自的看板。
const groups = [
  { id: 'analysis', name: '数据分析', color: '#4b4fd6', runs: ['b832cee78', 'b5493a30c'] },
  { id: 'apps', name: '应用开发', color: '#0f9d8a', runs: ['b30409df7', 'bb3fead79', 'befb19d27'] },
  { id: 'presentations', name: '汇报材料', color: '#a8771b', runs: ['b667b6858'] },
];

export const runId = (key: string) => 'x_r_' + key;
export const reportKey = groups[0].runs[0];
export const collaborationKey = groups[1].runs[0];

function makeRun(key: string) {
  const id = runId(key),
    r = RUNS[key];
  const log = clone(r.log);
  log.forEach((e, i) => (e.i = i));
  const b = makeBoard({ id, name: r.name, icon: r.icon, story: id, agents: r.agents, log });
  inBoard(b, () => {
    for (const t of Object.values(board.state.threads)) setRead(t.id, t.msgs.length);
  });
  return b;
}

export function seedRuns() {
  const remaining = new Set(Object.keys(RUNS));
  const add = ({ id, name, color, runs }) => {
    const boards = runs.filter((key) => remaining.delete(key)).map((key) => makeRun(key).id);
    if (boards.length) app.projects.push({ id: 'runs-' + id, name, color, boards });
  };
  groups.forEach(add);
  add({ id: 'other', name: '其他记录', color: '#6b6f78', runs: [...remaining] });
}

export function addRuns() {
  const own = {};
  samples.runs = RUNS;
  for (const key in RUNS) {
    const r = RUNS[key];
    const id = runId(key);
    own['r_' + key] = {
      name: r.name,
      icon: r.icon,
      why: r.why,
      real: 1,
      create: () => makeRun(key),
      then() {
        if (board.id === id && app.mode === 'board' && live() && !ui.playing) togglePlay();
      },
    };
    stories[id] = { script: {}, beats: {}, qa: {} };
  }
  const rest = { ...SCENES };
  for (const k in SCENES) delete SCENES[k];
  Object.assign(SCENES, own, rest);
}
