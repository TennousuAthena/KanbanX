import { app, board, inBoard, laneSetup } from './context.ts';
import { project } from './log.ts';
import { shapesFor } from './looks.ts';
import { page } from './page.ts';
import { cloneState, emptyState } from './state.ts';

/* 演示看板各自的剧情；真看板没有剧情 */
export const stories = { free: { script: {}, beats: {}, qa: {} } };

export function makeBoard({
  id,
  name,
  agents,
  story = 'free',
  log,
  read,
  chat,
  cam,
  icon: ic,
  open,
  shut,
  seen,
  mark,
  ckq,
  temporary = false,
}: Record<string, any>) {
  const looks = shapesFor(agents);
  agents = agents.map((a) => ({ ...a, shape: looks[a.id] })); // 造型定下来就不再变
  const clk = () => Object.fromEntries(agents.map((a) => [a.id, 0]));
  const b = {
    id,
    name,
    agents,
    story,
    icon: ic || null,
    cam: cam || null,
    P: {},
    PT: { x: 0, y: 0 },
    F: {},
    T: { x: 0, y: 0, s: 0.6 },
    box: { x: 0, y: -60, w: 1900, h: 1100 },
    lod: undefined, // 还没定远近，第一次露面时才定
    shown: true,
    acc: 0,
    moving: false,
    open: open || {},
    shut: shut || {},
    fl: null,
    bel: {},
    seen: seen || 0,
    mark: mark || null,
    ckq: ckq || null,
    chat: chat || [],
    ...laneSetup(agents),
    ...(stories[story] || stories.free),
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
    read: read || {},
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
    mates: {},
    mateKey: '',
    needSync: true,
    needLayout: false,
    edgesDirty: true,
    edit: null,
    fresh: null,
    undo: [],
    redo: [],
    pop: null,
    drafts: {},
    clock: clk(),
    replyClock: clk(),
    armed: {},
    visit: {},
    pass: 0,
    lastTick: 0,
  };
  page.dressBoard(b);
  if (!temporary) app.boards[id] = b;
  inBoard(b, () => {
    board.state = board.view = emptyState();
    if (log) {
      board.log = log;
      board.state = board.view = cloneState(project(board.log.length - 1));
    }
  });
  return b;
}
