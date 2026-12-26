/* 看板里各种东西长什么样。只写到处都用的字段，其余的各处自己认 */
export type Kind =
  'goal' | 'constraint' | 'decision' | 'question' | 'assumption' | 'activity' | 'plan' | 'result' | 'note';

/* 一张卡：目标、任务、决策、便签……都是它，按种类多出不同的字段 */
export interface Card {
  id: string;
  kind: Kind;
  title: string;
  status?: string;
  lane?: string; // 在哪条工作线
  agent?: string; // 谁负责
  by: string; // 谁放的
  at: number;
  upd: number; // 最近一次改动
  [k: string]: any;
}

/* 两张卡之间的关系 */
export interface Edge {
  id: string;
  from: string;
  to: string;
  rel: string;
  [k: string]: any;
}

export interface Message {
  by: string;
  at: number;
  text: string;
  [k: string]: any;
}

/* 一串评论 */
export interface Thread {
  id: string;
  card?: string;
  lane?: string;
  status: string;
  msgs: Message[];
  [k: string]: any;
}

type Dict<T = any> = Record<string, T>;

/* 由事件一条条推出来的状态：某一刻白板上有什么 */
export interface State {
  cards: Dict<Card>;
  edges: Dict<Edge>;
  threads: Dict<Thread>;
  tells: Dict; // 知会
  policy: Dict; // 每类事要不要先问
  stance: any; // 关注级别
  calls: Dict; // 提醒
  crit: Dict; // 标准的处理情况
  ever: Dict;
  names: Dict<string>; // 卡片标题，删掉了也还叫得出名字
  meta: Dict; // 每条工作线：标题、是否暂停……
  lanes: Dict<string[]>;
  [k: string]: any;
}

/* 一条事件：看板上发生的每件事都是一条，按次序记着 */
export interface LogEvent {
  type: string;
  t: number;
  by: string;
  [k: string]: any;
}

/* 一块看板的全部家当 */
export interface Board {
  id: string;
  name?: string;
  agentIds: string[];
  actors: Dict<{ name: string; c: string; icon?: string; shape?: string; job?: string }>;
  laneKeys: string[];
  allLanes: string[];
  laneDef: Dict;
  log: LogEvent[];
  state: State; // 现在
  view: State; // 正看着的那一刻：平时就是现在，回放时是过去
  histAt: number | null;
  pos: Dict;
  els: Dict;
  vis: Dict;
  undo: any[];
  redo: any[];
  sel: string | null;
  [k: string]: any;
}

export interface Project {
  id: string;
  name: string;
  color: string;
  boards: string[];
  [k: string]: any;
}
