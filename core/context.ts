import { shapesFor } from './looks.ts';
import type { Board, Project } from './types.ts';

/* =========================================================
   正在操作的看板，和整个应用只有一份的状态。
   同一时间只对着一块看板（board），别的在后台照常干活；换看板就是换指针，不搬数据
   ========================================================= */
interface App {
  boards: Record<string, Board>;
  projects: Project[];
  shelf: Record<string, any>;
  [k: string]: any;
}
export const app: App = {
  live: null, // 由看板服务打开时才有：内容是真的 agent 放上来的，不再模拟。页面启动时填上
  inBack: 0, // 大于 0 表示正在替后台看板干活
  mode: 'board', // wall 看全部，board 在看板里
  boards: {}, // 看板 id → 看板
  projects: [], // [{ id, name, color, boards: [看板 id] }]
  seeding: false,
  speed: 1,
  started: false,
  wallDirty: true,
  wallAt: 0,
  shelf: {}, // 看板 id → { b, p 项目 id, i 原来排第几, t }
  away: null,
  back: null,
  touchedAt: 0,
  readVer: 0,
  visRev: 0,
};

/* 还没打开任何看板时的空位，省得到处判断有没有 */
const blank = (): Board => ({
  id: '',
  agentIds: [],
  actors: {},
  laneKeys: [],
  allLanes: [],
  laneDef: {},
  log: [],
  state: null,
  view: null,
  histAt: null,
  agentCache: { n: -1, m: {} },
  pos: {},
  heights: {},
  natural: {},
  laneBox: {},
  tiles: {},
  frameW: 1500,
  anchorH: 900,
  read: {},
  els: {},
  vis: {},
  slow: {},
  sel: null,
  drag: null,
  filter: null,
  frameEls: {},
  frameVis: {},
  tileVis: {},
  edgeMid: {},
  needSync: true,
  needLayout: false,
  edgesDirty: true,
  edit: null,
  fresh: null,
  undo: [],
  redo: [],
  pop: null,
  drafts: {},
  clock: {},
  replyClock: {},
  armed: {},
  visit: {},
  pass: 0,
  lastTick: 0,
  script: {},
  beats: {},
  qa: {},
});
export let board: Board = blank();
export function unbind() {
  board = blank();
}

/* ---------- 参与者 ---------- */
const PEOPLE = {
  user: { name: '你', c: '#3f4047', icon: 'User' },
  board: { name: '白板', c: '#7a7f88', icon: 'Widget' },
};

export const nameOf = (id): string => {
  const m = (board.view || board.state) && (board.view || board.state).meta[id];
  return m && board.agentIds.includes(id) ? m.title : (board.actors[id] || board.actors.board).name;
};

export let LANE_VER = 0;

/* 一组 agent → 这个看板有哪几条工作线 */
export function laneSetup(agents) {
  LANE_VER++;
  const ids = agents.map((a) => a.id),
    shape = shapesFor(agents);
  return {
    agentIds: ids,
    laneKeys: ['decision', ...ids],
    allLanes: ['anchor', 'decision', ...ids],
    actors: {
      ...PEOPLE,
      ...Object.fromEntries(agents.map((a) => [a.id, { name: a.name, c: a.c, shape: shape[a.id], job: a.job || '' }])),
    },
    laneDef: {
      anchor: { title: '目标', add: '约束', kind: 'constraint' },
      decision: { title: '决策', min: 196, add: '决策', kind: 'decision' },
      ...Object.fromEntries(
        agents.map((a) => [a.id, { title: a.name, agent: a.id, min: 226, add: '任务', kind: 'plan' }]),
      ),
    },
  };
}

export const LISTENERS: ((e?: any) => void)[] = [];

export const live = () => board.histAt === null;

export const nowView = () => (live() ? Date.now() : board.log[board.histAt].t);

/* ---------- 每个看板一整套状态：同一时间只对着一块，换看板就是换指针 ---------- */
export function bind(b: Board) {
  board = b;
  app.readVer++;
}

/* 临时换到某个看板里做一件事，做完换回来 */
export function inBoard<T>(b: Board, fn: () => T): T {
  if (b === board) return fn();
  const prev = board;
  bind(b);
  app.inBack++;
  try {
    return fn();
  } finally {
    app.inBack--;
    bind(prev);
  }
}

/* 过一会儿再做的事，要回到当初那个看板里做 */
export const later = (fn: () => void, ms: number) => {
  const b = board;
  return setTimeout(() => {
    if (app.boards[b.id] === b) inBoard(b, fn);
  }, ms);
};

export const projOf = (b): Project => app.projects.find((p) => p.boards.includes(b.id));

export const allBoards = (): Board[] => app.projects.flatMap((p) => p.boards.map((id) => app.boards[id]));

export function watchWall() {
  LISTENERS.push(() => {
    app.wallDirty = true;
  });
}

export const shelved = () => Object.values(app.shelf).map((x) => x.b);
