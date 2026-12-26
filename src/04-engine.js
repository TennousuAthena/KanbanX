<script>
'use strict';
/* =========================================================
   第 1 部分：基础、事件日志与布局
   白板的一切状态都由一串事件推导出来（event sourcing）。
   agent 调用工具、你改卡片写评论，都只是往后追加事件；
   画布、待处理、评论、agent 摘要都是这串事件的投影，所以能回放、能撤销。
   ========================================================= */
const LIVE = window.BOARD_LIVE || null;   // 由看板服务打开时才有：内容是真的 agent 放上来的，不再模拟
const _DOM = Object.create(null);
const $id = id => _DOM[id] || (_DOM[id] = document.getElementById(id));
const $ = (s, r = document) => (r === document && /^#[\w-]+$/.test(s)) ? $id(s.slice(1)) : r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }, ESC_RE = /[&<>"']/;
const esc = s => { s = String(s ?? ''); return ESC_RE.test(s) ? s.replace(/[&<>"']/g, c => ESC_MAP[c]) : s; };
const fastClone = o => {
  if (!o || typeof o !== 'object') return o;
  if (Array.isArray(o)) { const a = new Array(o.length); for (let i = 0; i < o.length; i++) a[i] = fastClone(o[i]); return a; }
  const r = {}; for (const k in o) r[k] = fastClone(o[k]); return r;
};
const fastSame = (a, b) => {
  if (a === b) return true;
  if (a == null && b == null) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!fastSame(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  let n = 0;
  for (const k in a) { n++; if (!(k in b) || !fastSame(a[k], b[k])) return false; }
  for (const k in b) n--;
  return n === 0;
};
const clone = fastClone;
const same = fastSame;
const last = a => a[a.length - 1];
const uid = p => p + Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 5);
const shortT = (s, n = 18) => { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; };
function merge(t, p) {
  for (const k in p) {
    const v = p[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && t[k] && typeof t[k] === 'object' && !Array.isArray(t[k])) merge(t[k], v);
    else t[k] = clone(v);
  }
  return t;
}

/* ---------- 时间 ---------- */
const MIN = 60e3, DAY = 864e5;
const LOAD = Date.now();
const pad2 = n => String(n).padStart(2, '0');
function dayAt(off, h, m) { const d = new Date(LOAD); d.setDate(d.getDate() + off); d.setHours(h, m, 0, 0); return d.getTime(); }
const ago = mins => LOAD - mins * MIN;
let TODAY0 = 0;
function today0() {
  const n = Date.now();
  if (n < TODAY0 || n >= TODAY0 + DAY) { const d = new Date(n); TODAY0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  return TODAY0;
}
const dayDiff = t => Math.ceil((today0() - t) / DAY) || 0;
const mmdd = t => { const d = new Date(t); return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
const fmtClock = t => { const d = new Date(t); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
const fmtSec = t => fmtClock(t) + ':' + pad2(new Date(t).getSeconds());
const fmtShort = t => { const k = dayDiff(t); return k === 0 ? fmtClock(t) : k === 1 ? '昨天' : mmdd(t); };
const fmtNear = t => { const k = dayDiff(t); return k === 0 ? fmtClock(t) : k === 1 ? '昨天 ' + fmtClock(t) : mmdd(t); };
const fmtWhen = t => { const k = dayDiff(t); return (k === 0 ? '今天' : k === 1 ? '昨天' : mmdd(t)) + ' ' + fmtClock(t); };
function fmtDur(ms) {
  const m = Math.max(0, Math.round(ms / MIN));
  if (m < 1) return '刚刚';
  if (m < 60) return m + ' 分钟';
  const h = m / 60;
  return h < 24 ? (Math.floor(h * 2) / 2) + ' 小时' : Math.floor(h / 24) + ' 天';
}

/* ---------- 参与者与图标 ---------- */
const PEOPLE = { user: { name: '你', c: '#3f4047', icon: 'User' }, board: { name: '白板', c: '#7a7f88', icon: 'Widget' } };
let ACTORS = PEOPLE, AGENT_IDS = [];          // 每个看板有自己的一组 agent，换看板时整组换掉
const nameOf = id => { const m = (V || S) && (V || S).meta[id]; return m && AGENT_IDS.includes(id) ? m.title : (ACTORS[id] || ACTORS.board).name; };

/* 图标全部来自 Reicon（表在 03a-icons.html）。这里只管哪件事用哪个：同一件事在哪里都是同一个图标 */
const IC = {
  goal: 'Flag', constraint: 'Lock', decision: 'Judge', question: 'HelpCircle', assumption: 'Bulb2', activity: 'Pulse', done: 'CheckCircle', result: 'Chart2', note: 'Stickynote', plan: 'Record', task: 'Checklist', wait: 'Hourglass', paused: 'PauseCircle', idle: 'Coffee', load: 'Loader',
  comment: 'CommentDots', reply: 'CommentDots', edit: 'Edit2', trash: 'Trash2', copy: 'Copy', link: 'Link', unlink: 'LinkBroken', flip: 'ArrowSwapHorizontal', swap: 'Shuffle', again: 'Restart', undo: 'Undo', redo: 'Redo', first: 'ArrowsUp', send: 'FolderMove', back: 'Magnet', info: 'InfoCircle', convert: 'Convertshape',
  plus: 'Add', minus: 'Minus', x: 'X', check: 'Check', grip: 'Menu', up: 'ArrowUp', go: 'ArrowRight', open: 'ArrowDoorIn', find: 'Search', ask: 'MessageQuestion', auto: 'MagicWand', suggest: 'Magicpen', mark: 'Bookmark', seen: 'Eye', drag: 'Hand',
  play: 'Play-f', pause: 'Pause-f', more: 'MoreH-f', fit: 'Fullscreen', down: 'ChevronDown', moon: 'Moon', sun: 'Sun2', history: 'History', calls: 'TerminalSquare', inbox: 'Inbox', summary: 'BookOpen', look2: 'Palette', warn: 'AlertTriangle', wall: 'Widget', agent: 'Cpu', project: 'Folder', board: 'Kanban', star: 'Star',
  fold: 'Layers', right: 'ChevronRight', left: 'ChevronLeft', upc: 'ChevronUp', help: 'HelpSquare', keys: 'Keyboard', notes: 'Subtitles', later: 'AlarmSleep', next: 'SkipNext', failed: 'AlertCircle', scene: 'Clapperboard', eta: 'Timer', today: 'CalendarDay', perm: 'Key', ext: 'Globe', need: 'Upload2', park: 'Archive2', policy: 'Tuning2', tell: 'BellRing', rel: 'Hierarchy3', loop: 'Repeat3', mind: 'PinTack', way: 'Route', late: 'AlarmClock', cost: 'Coins', odd: 'AlertTriangle', gone: 'Fire', out: 'Earth', clash: 'ArrowSwapHorizontal', found: 'Eye', chat: 'Dialog', tour: 'Signpost', plain: 'LanguageCircle', rise: 'TrendUp', fall: 'TrendDown', aim: 'Bullseye', file: 'File', free: 'Balloon', dl: 'Download2', hush: 'BellOff', check2: 'ClipboardCheck', owe: 'Handshake', spot: 'Glasses', here: 'Walk',
  title: 'Text', text: 'Text', body: 'TextalignLeft', summaryText: 'TextalignLeft', crit: 'ClipboardTick', why: 'QuoteUp', rejected: 'CloseCircle', context: 'InfoCircle', options: 'ListSquare', steps: 'Checklist', sub: 'Note2', look: 'Star', created: 'CalendarAdd', updated: 'CalendarEdit', used: 'Stopwatch', clock: 'ClockCircle', origin: 'InboxIn', checked: 'ClipboardCheck', out: 'Text', doubt: 'AlertTriangle',
  依赖: 'Hourglass', 影响: 'Bolt', 依据: 'Book2', 产出: 'Package', 补充: 'Paperclip', 取代: 'Repeat3', 卡住: 'Forbidden2', 提醒: 'Bell', 回应: 'CommentDots',
};
const ICO_CACHE = Object.create(null);
const icon = (k, cls = '') => {
  const n = IC[k] || k;
  if (!cls) return ICO_CACHE[n] || (ICO_CACHE[n] = `<svg class="ico${n === 'Play-f' || n === 'Pause-f' ? ' med' : ''}" aria-hidden="true"><use href="#r-${n}"/></svg>`);
  return `<svg class="ico${n === 'Play-f' || n === 'Pause-f' ? ' med' : ''} ${cls}" aria-hidden="true"><use href="#r-${n}"/></svg>`;
};
const FILLED = {};   // 有没有填充样式，查过一次就记住
const solid = (k, cls) => { const n = IC[k] || k; return icon((FILLED[n] ??= !!document.getElementById(`r-${n}-f`)) ? n + '-f' : n, cls); };
/* 项目、看板起名时自动配图标；你自己选过的优先 */
const GUESS = [[/睡|眠/, 'MoonSleep'], [/测试|缺陷|bug|qa/i, 'Bug'], [/实验|试验|研究|科研/, 'Flask'], [/论文|文档|报告|笔记/, 'DocumentText'], [/汇报|答辩|演讲|组会/, 'PresentationPlay'], [/幻灯|ppt/i, 'Presentation2'], [/讲稿|录音|播客|口播/, 'Microphone'], [/记账|预算|财|钱|报销/, 'Wallet'],
  [/前端|网页|界面/, 'Window'], [/后端|服务|运维|接口/, 'Server'], [/开发|代码|编程|程序/, 'CodeSquare'], [/上架|发布|上线|推广/, 'Rocket'], [/行程|地图/, 'Map'], [/路线|景点/, 'MapPoint'], [/旅|机票|出差/, 'Airplane'], [/预订|订票|门票/, 'Ticket'], [/酒店|住/, 'Bed'], [/数据/, 'Database'],
  [/文献|阅读|读书|资料/, 'BookOpen'], [/查证|校对|核对|质检/, 'Verified'], [/审|合规|安全|法务/, 'ShieldCheck'], [/提纲|清单|任务/, 'Checklist'], [/写|文案|稿/, 'PenNib'], [/素材|图片|截图/, 'Image'], [/图|设计|美术|配色/, 'Palette2'], [/拍|摄影|相机/, 'Camera'], [/视频|剪辑/, 'Video'], [/音乐|配乐|歌/, 'MusicNote'],
  [/翻译|英语|语言/, 'LanguageCircle'], [/健康|医|病|心/, 'HeartPulse'], [/模型|训练|算法|ai/i, 'Cpu'], [/分析|统计|指标/, 'Pie'], [/游戏/, 'Gamepad'], [/家|装修|搬/, 'Home2'], [/课|考试|毕业|申请/, 'GraduationCap'], [/会议|日程|排期|计划/, 'Calendar'], [/买|购|商店|店/, 'ShoppingBag'], [/客服|沟通|聊/, 'CommentDots'], [/团队|招聘|人/, 'Users'], [/网站|外贸|国际/, 'Globe']];
const guessIcon = (name, d) => (GUESS.find(([r]) => r.test(name)) || [0, d])[1];
const bIcon = b => b.icon || guessIcon(b.name, 'Kanban'), pIcon = p => p.icon || guessIcon(p.name, 'Folder');

/* 卡片类型：图标和两三个字的名字 */
function kindInfo(c) {
  switch (c.kind) {
    case 'goal': return ['goal', '目标'];
    case 'constraint': return ['constraint', '约束'];
    case 'decision': return ['decision', c.status === 'superseded' ? '已取代' : '决策'];
    case 'question': return c.need ? ['need', '待提供'] : ['question', '待决策'];
    case 'assumption': return c.status === 'rejected' ? ['rejected', '已否决'] : ['assumption', '假设'];
    case 'activity': return c.ext && c.status !== 'done' ? ['ext', '等待外部'] : { done: ['done', '已完成'], waiting: ['wait', '等待决策'], paused: ['paused', '已暂停'], failed: ['failed', '出错'] }[c.status] || ['activity', '进行中'];
    case 'result': return c.stale ? ['again', '待重做'] : ['result', '结果'];
    case 'note': return ['note', '便签'];
    case 'plan': return c.parked ? ['park', '已搁置'] : c.ext ? ['ext', '等待外部'] : c.status === 'blocked' ? ['wait', '等待中'] : ['plan', '待开始'];
  }
  return ['note', c.kind];
}
const FIELD_ZH = { title: '标题', body: '说明', crit: '标准', why: '理由', rejected: '未选', context: '背景', options: '选项', steps: '步骤', sub: '备注', summary: '说明', look: '重点', text: '内容', mind: '注意', media: '附件' };

/* ---------- 工作线 ---------- */
let LANE_KEYS = [], ALL_LANES = [], LANE_DEF = {}, LANE_VER = 0;
/* 一组 agent → 这个看板有哪几条工作线 */
function laneSetup(agents) {
  LANE_VER++;
  const ids = agents.map(a => a.id), shape = shapesFor(agents);
  return {
    AGENT_IDS: ids, LANE_KEYS: ['decision', ...ids], ALL_LANES: ['anchor', 'decision', ...ids],
    ACTORS: { ...PEOPLE, ...Object.fromEntries(agents.map(a => [a.id, { name: a.name, c: a.c, shape: shape[a.id], job: a.job || '' }])) },
    LANE_DEF: {
      anchor: { title: '目标', add: '约束', kind: 'constraint' }, decision: { title: '决策', min: 196, add: '决策', kind: 'decision' },
      ...Object.fromEntries(agents.map(a => [a.id, { title: a.name, agent: a.id, min: 226, add: '任务', kind: 'plan' }])),
    },
  };
}

/* ---------- 事件日志与状态投影 ---------- */
let LOG = [];
let S = null;       // 现在的状态
let V = null;       // 画面正在显示的状态（现在，或回放到的某一刻）
let HIST = null;    // null 表示在看现在；否则是回放到的事件序号
let SEEDING = false;
const LISTENERS = [];

const bumpRev = s => { s._rev = (s._rev || 0) + 1; };
function emptyState() {
  const meta = {}; for (const k of ALL_LANES) meta[k] = { title: LANE_DEF[k].title, paused: false };
  const s = { cards: {}, edges: {}, threads: {}, tells: {}, policy: {}, stance: null, calls: {}, crit: {}, ever: {}, names: {}, meta, lanes: Object.fromEntries(ALL_LANES.map(k => [k, []])) };
  Object.defineProperty(s, '_rev', { value: 0, writable: true });
  return s;
}
function cloneState(s) {
  const r = fastClone(s);
  Object.defineProperty(r, '_rev', { value: s._rev || 0, writable: true });
  return r;
}
function laneRemove(s, id) { for (const k in s.lanes) { const i = s.lanes[k].indexOf(id); if (i >= 0) s.lanes[k].splice(i, 1); } }
function laneInsert(s, lane, id, pos) {
  const arr = s.lanes[lane]; if (!arr) return;
  let i = arr.length;
  if (pos && pos.after && arr.includes(pos.after)) i = arr.indexOf(pos.after) + 1;
  else if (pos && pos.before && arr.includes(pos.before)) i = arr.indexOf(pos.before);
  arr.splice(i, 0, id);
}
const laneIn = (s, k) => s.lanes[k] ? k : AGENT_IDS[0] || 'anchor';   // 那条线已经删了，就放到第一个 agent 名下
const seat = (s, c) => { c.free = false; c.lane = laneIn(s, c.lane && c.lane !== 'board' ? c.lane : c.agent); };
function laneOf(s, id) { for (const k in s.lanes) { const i = s.lanes[k].indexOf(id); if (i >= 0) return { lane: k, idx: i }; } return null; }
const isTask = c => c.kind === 'plan' || c.kind === 'activity';

function apply(s, e) {
  const C = s.cards[e.id];
  const touch = id => { const c = s.cards[id]; if (!c) return; if (last(c.hist) !== e.i) c.hist.push(e.i); c.v++; };
  const named = c => { s.names[c.id] = c.title || c.text || ''; };
  const fixFree = c => { if (c.free && c.kind !== 'note') { seat(s, c); laneRemove(s, c.id); laneInsert(s, c.lane, c.id); } else if (c.free) laneRemove(s, c.id); };
  switch (e.type) {
    case 'place': {
      const c = Object.assign(clone(e.card), { by: e.by, at: e.t, upd: e.t, v: 1, hist: [e.i] });
      if (!c.agent && isTask(c) && AGENT_IDS.includes(c.lane)) c.agent = c.lane;
      laneRemove(s, c.id); s.cards[c.id] = c; s.ever[c.id] = 1; named(c);
      if (c.free && c.kind !== 'note') seat(s, c);   // 只有便签能随处放
      if (!c.free) { c.lane = laneIn(s, c.lane); if (isTask(c) && c.agent && !s.lanes[c.agent]) c.agent = c.lane; laneInsert(s, c.lane, c.id, e.pos); }
      break;
    }
    case 'update': if (!C) break; merge(C, e.patch); C.upd = e.t; named(C); fixFree(C); touch(e.id); break;
    case 'edit':
      if (!C) break;
      for (const k in e.patch) C[k] = clone(e.patch[k]);
      C.upd = e.t; named(C); fixFree(C);
      if (e.by === 'user') { const f = Object.keys(e.patch).filter(k => FIELD_ZH[k]); if (f.length) C.edited = { at: e.t, fields: f }; }   // 只换了颜色，不用 agent 再读一遍
      touch(e.id); break;
    case 'ack': {   // agent 读到了你的改动
      if (!C) break;
      const f = C.edited ? C.edited.at : C.at;
      if (!C.ack || C.ack.for !== f) C.ack = { for: f, by: [] };
      if (!C.ack.by.includes(e.by)) C.ack.by.push(e.by);
      if (e.text) C.ack.text = e.text;
      touch(e.id); break;
    }
    case 'suggest':  // agent 想改你写的内容，只能提建议
      s.ever[e.sid] = 1; if (!C) break;
      C.suggest = { by: e.by, field: e.field, value: e.value, why: e.why, at: e.t }; touch(e.id); break;
    case 'suggestion': {
      if (!C || !C.suggest) break;
      if (e.ok) { C[C.suggest.field] = C.suggest.value; named(C); }
      C.suggest = null; C.upd = e.t; touch(e.id); break;
    }
    case 'relane': {
      if (!C) break;
      laneRemove(s, e.id); C.lane = laneIn(s, e.lane); C.free = false; laneInsert(s, C.lane, e.id, e.pos);
      if (isTask(C) && AGENT_IDS.includes(C.lane)) C.agent = C.lane;
      touch(e.id); break;
    }
    case 'move': {   // 便签：挪位置、改宽、改叠放次序。w、z 没带就不变，带了空值是恢复自动
      if (!C || C.kind !== 'note') break;
      laneRemove(s, e.id); C.free = true; C.x = e.x; C.y = e.y; for (const k of ['w', 'z']) if (e[k]) C[k] = e[k]; else if (e[k] === null) delete C[k];
      if (last(C.hist) !== e.i) C.hist.push(e.i); if (e.agent !== undefined && (e.agent || null) !== (C.agent || null)) { C.agent = e.agent; C.v++; } break;   // 内容没变就不算新的一版，免得图片跟着重画
    }
    case 'link': if (!s.cards[e.from] || !s.cards[e.to] || e.from === e.to) break; s.edges[e.id] = { id: e.id, from: e.from, to: e.to, rel: e.rel }; touch(e.from); touch(e.to); break;
    case 'relink': {
      const x = s.edges[e.id]; if (!x) break;
      if (e.rel) x.rel = e.rel;
      if (e.flip) [x.from, x.to] = [x.to, x.from];
      touch(x.from); touch(x.to); break;
    }
    case 'unlink': { const x = s.edges[e.id]; if (!x) break; delete s.edges[e.id]; touch(x.from); touch(x.to); break; }
    case 'lane': if (s.meta[e.lane]) Object.assign(s.meta[e.lane], e.patch, 'paused' in e.patch ? { at: e.t } : {}); break;
    case 'tell': s.ever[e.nid] = 1; s.tells[e.nid] = { id: e.nid, card: e.id || null, by: e.by, k: e.k, text: e.text, ops: e.ops || [], at: e.t, st: e.mute ? 'mute' : 'new' }; if (C) touch(e.id); break;   // agent 说一声：不用你动手，但该让你知道
    case 'told': { const n = s.tells[e.nid]; if (!n) break; n.st = e.st; n.how = e.how || null; n.seen = e.t; if (n.card) touch(n.card); break; }
    case 'policy': s.policy[e.k] = e.v; break;
    case 'stance': s.stance = e.v ? { v: e.v, at: e.t } : null; break;   // 这块看板你打算管多细
    case 'call': s.calls[e.cid] = { id: e.cid, card: e.id || null, text: e.text || '', at: e.at || 0, on: e.on || null, whole: !!e.whole, mine: !!e.mine, n0: e.i, made: e.t, st: 'wait' }; if (C) touch(e.id); break;   // 到时候叫我
    case 'called': { const x = s.calls[e.cid]; if (!x) break; x.st = e.st; if (e.at) { x.at = e.at; x.on = null; } x.done = e.st === 'wait' ? null : e.t; if (e.st === 'wait' && !e.at) x.n0 = e.n0 ?? x.n0; if (x.card && s.cards[x.card]) touch(x.card); break; }
    case 'okd': if (!C) break; C.okd = e.v === undefined ? e.t : e.v; touch(e.id); break;   // 盘过了，还算数
    case 'crit': if (e.v) s.crit[e.k] = e.v; else delete s.crit[e.k]; break;   // 某条标准先不管
    case 'comment': {
      let t = s.threads[e.tid];
      if (!t) t = s.threads[e.tid] = { id: e.tid, card: e.card || null, lane: e.lane || null, part: e.part || null, label: e.label || null, to: e.to || null, status: 'open', at: e.t, msgs: [] };
      if (e.fix && t.msgs.length && t.msgs[t.msgs.length - 1].by === e.by) t.msgs[t.msgs.length - 1].text = e.text;   // 改掉刚说的那句，不另起一条
      else t.msgs.push({ by: e.by, text: e.text, at: e.t, ref: e.ref || null });
      if (e.by === 'user') t.status = 'open';
      if (t.card) touch(t.card);
      break;
    }
    case 'thread': { const t = s.threads[e.tid]; if (!t) break; Object.assign(t, e.patch); if (t.card) touch(t.card); break; }
    case 'remove':
      if (!C) break;
      laneRemove(s, e.id); delete s.cards[e.id]; if (e.forget) delete s.ever[e.id];
      for (const k in s.edges) if (s.edges[k].from === e.id || s.edges[k].to === e.id) { const x = s.edges[k]; delete s.edges[k]; touch(x.from); touch(x.to); }
      for (const k in s.threads) if (s.threads[k].card === e.id) s.threads[k].cardGone = true;
      break;
    case 'restore': {   // 回到某张卡当时的样子：撤销删除、撤销移动、撤销拍板都用它
      const c = clone(e.card);
      c.hist = (C && Array.isArray(C.hist) ? C.hist : Array.isArray(c.hist) ? c.hist : []).concat(e.i); c.v = Math.max(C ? C.v : 0, c.v || 0) + 1;
      laneRemove(s, e.id); s.cards[e.id] = c; named(c);
      if (e.lane) { c.free = false; delete c.x; delete c.y; c.lane = laneIn(s, e.lane); if (isTask(c) && c.agent && !s.lanes[c.agent]) c.agent = c.lane; s.lanes[c.lane].splice(clamp(e.idx || 0, 0, s.lanes[c.lane].length), 0, e.id); }
      else if (c.kind !== 'note') { seat(s, c); laneInsert(s, c.lane, e.id); }
      else { c.free = true; }
      for (const k in s.edges) if (s.edges[k].from === e.id || s.edges[k].to === e.id) delete s.edges[k];
      for (const x of e.edges || []) if (s.cards[x.from] && s.cards[x.to] && x.from !== x.to) { s.edges[x.id] = clone(x); touch(x.from); touch(x.to); }
      for (const k in s.threads) if (s.threads[k].card === e.id) s.threads[k].cardGone = false;
      break;
    }
  }
  bumpRev(s);
}
let READ_VER = 0, VIS_REV = 0;
const setRead = (id, n) => { if (READ[id] !== n) { READ[id] = n; READ_VER++; } };
const CP_STEP = 64, WIN_MAX = 64;
function _projCache() {
  let c = B && B._proj;
  if (!c || c.log !== LOG || c.lv !== LANE_VER || LOG.length < c.len) {
    c = { log: LOG, lv: LANE_VER, len: LOG.length, cps: new Map(), win: new Map(), lastK: -1, lastS: null };
    if (B) B._proj = c;
  }
  c.len = LOG.length;
  return c;
}
function _putWin(c, k, s) {
  if (c.win.size >= WIN_MAX) c.win.delete(c.win.keys().next().value);
  c.win.set(k, s);
}
/* 写时复制单步推进：update/edit 等单卡事件只拷贝被改的那 1 张卡，而非整块看板 200 张卡 */
function cowStep(s, e) {
  const r = {
    cards: s.cards, edges: s.edges, threads: s.threads, tells: s.tells, policy: s.policy,
    stance: s.stance, calls: s.calls, crit: s.crit, ever: s.ever, names: s.names, meta: s.meta, lanes: s.lanes,
  };
  Object.defineProperty(r, '_rev', { value: s._rev || 0, writable: true });
  const t = e.type;
  if (t === 'update' || t === 'edit' || t === 'ack' || t === 'suggest' || t === 'suggestion' || t === 'okd') {
    if (e.id && s.cards[e.id]) {
      r.cards = { ...s.cards, [e.id]: fastClone(s.cards[e.id]) };
      if (t === 'update' || t === 'edit' || t === 'suggestion') r.names = { ...s.names };
      if (t === 'suggest') r.ever = { ...s.ever };
      if (t === 'update' || t === 'edit') {
        const c = s.cards[e.id];
        if (c.free || (e.patch && 'free' in e.patch) || (e.patch && 'kind' in e.patch)) {
          r.lanes = {}; for (const k in s.lanes) r.lanes[k] = s.lanes[k].slice();
        }
      }
    }
    apply(r, e); return r;
  }
  if (t === 'tell' || t === 'told') {
    r.tells = { ...s.tells };
    if (t === 'tell') r.ever = { ...s.ever };
    if (e.id && s.cards[e.id]) r.cards = { ...s.cards, [e.id]: fastClone(s.cards[e.id]) };
    else if (t === 'told' && s.tells[e.nid] && s.tells[e.nid].card && s.cards[s.tells[e.nid].card]) {
      const cid = s.tells[e.nid].card; r.cards = { ...s.cards, [cid]: fastClone(s.cards[cid]) };
    }
    apply(r, e); return r;
  }
  if (t === 'comment' || t === 'thread') {
    r.threads = { ...s.threads };
    const tid = e.tid, oldT = s.threads[tid];
    if (oldT) r.threads[tid] = fastClone(oldT);
    const cid = e.card || (oldT && oldT.card);
    if (cid && s.cards[cid]) r.cards = { ...s.cards, [cid]: fastClone(s.cards[cid]) };
    apply(r, e); return r;
  }
  const f = cloneState(s); apply(f, e); return f;
}
function project(k) {
  const hi = Math.min(k, LOG.length - 1);
  if (hi < 0) return emptyState();
  const c = _projCache();
  if (hi === LOG.length - 1 && S && B && B._proj === c && c.sLen === LOG.length) return S;
  if (c.lastK === hi && c.lastS) return c.lastS;
  const exact = c.win.get(hi) || c.cps.get(hi);
  if (exact) { c.lastK = hi; c.lastS = exact; return exact; }
  // Fast path: 1-step forward scrub using copy-on-write
  if (c.lastS && c.lastK >= 0 && c.lastK < hi && hi - c.lastK <= CP_STEP) {
    let s = c.lastS;
    for (let j = c.lastK + 1; j <= hi; j++) {
      s = cowStep(s, LOG[j]);
      if (j > 0 && j % CP_STEP === 0 && !c.cps.has(j)) c.cps.set(j, s);
      _putWin(c, j, s);
    }
    c.lastK = hi; c.lastS = s; return s;
  }
  let start = -1, s = null;
  const cpK = Math.floor(hi / CP_STEP) * CP_STEP;
  for (let j = cpK; j >= 0; j -= CP_STEP) { const snap = c.cps.get(j); if (snap) { start = j; s = cloneState(snap); break; } }
  if (!s) s = emptyState();
  for (let j = start + 1; j <= hi; j++) {
    s = start >= 0 ? cowStep(s, LOG[j]) : (apply(s, LOG[j]), s);
    if (j > 0 && j % CP_STEP === 0 && !c.cps.has(j)) c.cps.set(j, start >= 0 ? s : cloneState(s));
    if (hi - j < WIN_MAX) _putWin(c, j, start >= 0 ? s : cloneState(s));
  }
  c.lastK = hi; c.lastS = s;
  return s;
}
function emit(e) {
  e.i = LOG.length;
  if (e.t == null) e.t = Date.now();
  LOG.push(e);
  if (B && B._proj) { const c = B._proj; if (c.lastS === S) { c.lastK = -1; c.lastS = null; } c.win.delete(e.i); }
  apply(S, e);
  if (B) { const c = _projCache(); c.sLen = LOG.length; if (e.i > 0 && e.i % CP_STEP === 0) c.cps.set(e.i, cloneState(S)); }
  if (HIST === null) V = S;
  for (const f of LISTENERS) f(e);
  if (typeof wake === 'function') wake();
  return e;
}
/* 记下一张卡现在的样子（位置、连线一起），撤销时用 */
function snapshot(id) {
  const p = laneOf(S, id);
  return { id, card: clone(S.cards[id]), lane: p && p.lane, idx: p ? p.idx : 0, edges: Object.values(S.edges).filter(x => x.from === id || x.to === id).map(clone) };
}

/* ---------- agent 能调用的白板工具 ---------- */
const eid = (a, b) => `e_${a}_${b}`;
const board = {
  place: (by, card, pos, t) => emit({ type: 'place', by, card, pos, t }),
  update: (by, id, patch, t) => S.cards[id] && emit({ type: 'update', by, id, patch, t }),
  file: (by, id, lane, pos, t) => emit({ type: 'relane', by, id, lane, pos, t }),
  link: (by, from, to, rel, t) => S.cards[from] && S.cards[to] && emit({ type: 'link', by, id: eid(from, to), from, to, rel, t }),
  unlink: (by, from, to, t) => S.edges[eid(from, to)] && emit({ type: 'unlink', by, id: eid(from, to), from, to, t }),
  reply: (by, tid, text, ref, t) => emit({ type: 'comment', by, tid, text, ref, t }),
  suggest: (by, sid, id, field, value, why, t) => emit({ type: 'suggest', by, sid, id, field, value, why, t }),
  ack: (by, id, text, t) => emit({ type: 'ack', by, id, text, t }),
};
/* 你在卡片上做的操作 */
const act = (op, id, patch, t) => emit({ type: 'update', by: 'user', op, id, patch, t });

/* ---------- 谁负责这张卡、agent 此刻的状态：都从卡片推出来，不另存一份 ---------- */
const agentOf = c => c.agent || (AGENT_IDS.includes(c.lane) ? c.lane : AGENT_IDS.includes(c.by) ? c.by : null);
const what = c => c.short || shortT(c.title, 14);
/* ---------- 懒索引：每个 (s, s._rev) 只扫一遍 ---------- */
const IDX_CACHE = new WeakMap();
function idxOf(s) {
  const rev = s._rev || 0, hit = IDX_CACHE.get(s);
  if (hit && hit.rev === rev && hit.lv === LANE_VER) return hit;
  const threadsByCard = new Map(), openThreadsByCard = new Map(), tellsByCard = new Map(), tellsAll = [];
  const callsAll = [], callsByCard = new Map(), unread = [], cardsByAgent = new Map(), qNo = new Map();
  let goal = null, hasAim = false;
  for (const id in s.cards) {
    const c = s.cards[id];
    if (!goal && c.kind === 'goal') goal = c;
    if (!hasAim && (c.aim || c.meets)) hasAim = true;
    if (c.kind === 'result' && c.review === 'pending' && !c.stale) unread.push(c);
    const a = agentOf(c); if (a) { let l = cardsByAgent.get(a); if (!l) cardsByAgent.set(a, l = []); l.push(c); }
  }
  unread.sort((a, b) => a.at - b.at);
  for (const k in s.lanes) {
    if (!AGENT_IDS.includes(k)) continue;
    let qi = 0; const arr = s.lanes[k];
    for (let i = 0; i < arr.length; i++) { const c = s.cards[arr[i]]; if (c && c.kind === 'plan' && !c.parked && !c.ext) qNo.set(c.id, ++qi); }
  }
  for (const id in s.threads) {
    const t = s.threads[id]; if (t.gone || t.cardGone || !t.card) continue;
    let l = threadsByCard.get(t.card); if (!l) threadsByCard.set(t.card, l = []); l.push(t);
    if (t.status === 'open') { let o = openThreadsByCard.get(t.card); if (!o) openThreadsByCard.set(t.card, o = []); o.push(t); }
  }
  for (const id in s.tells) {
    const n = s.tells[id]; if (n.st !== 'new') continue;
    if (!n.card || s.cards[n.card]) tellsAll.push(n);
    if (n.card) { let l = tellsByCard.get(n.card); if (!l) tellsByCard.set(n.card, l = []); l.push(n); }
  }
  tellsAll.sort((a, b) => b.at - a.at);
  for (const l of tellsByCard.values()) if (l.length > 1) l.sort((a, b) => b.at - a.at);
  for (const id in s.calls) {
    const x = s.calls[id]; if (x.st !== 'wait' || (x.card && !s.cards[x.card])) continue;
    callsAll.push(x);
    if (x.card && !callsByCard.has(x.card)) callsByCard.set(x.card, x);
  }
  const over = stanceOf(s) === 'close' && unread.length >= LIMIT;
  const agentStates = new Map();
  const idx = { rev, lv: LANE_VER, threadsByCard, openThreadsByCard, openThreads: [], tellsByCard, tellsAll, callsAll, callsByCard, unread, over, cardsByAgent, qNo, goal, hasAim, agentStates, critMap: new Map(), dsCache: Object.create(null) };
  for (const l of openThreadsByCard.values()) for (let i = 0; i < l.length; i++) idx.openThreads.push(l[i]);
  IDX_CACHE.set(s, idx);
  return idx;
}
function agentState(s, a) {
  const ix = idxOf(s);
  const cached = ix.agentStates.get(a); if (cached) return cached;
  let run = null, n = 0, wait = null, blk = null, fin = null, pz = null, bad = null, ext = null, hasPlan = false;
  const list = ix.cardsByAgent.get(a) || [];
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c.kind === 'activity') {
      if (c.status === 'running') { n++; if (!run || (c.focus || c.started || 0) > (run.focus || run.started || 0)) run = c; }
      else if (c.ext && c.status !== 'done') ext = c; else if (c.status === 'paused') pz = c; else if (c.status === 'failed' && (!bad || c.upd > bad.upd)) bad = c;
    } else if (c.kind === 'question' && c.status === 'open') wait = c;
    else if (c.kind === 'plan' && !c.parked) { hasPlan = true; if (c.status === 'blocked') blk = blk || c; }
    else if (c.kind === 'result' && c.by === a && (!fin || c.at > fin.at)) fin = c;
  }
  let res;
  if (run && run.quietAt && !(s.meta[a] && s.meta[a].paused)) res = { state: 'stuck', card: run.id, text: `${what(run)} · 无进展` };
  else if (s.meta[a] && s.meta[a].paused) res = { state: 'off', card: (run || wait || blk || fin || {}).id, text: run ? what(run) : '' };
  else if (run) res = { state: 'run', card: run.id, text: `${what(run)} · ${run.stepNote || '开始'}`, more: n - 1 };
  else if (wait) res = { state: 'wait', card: wait.id, text: wait.short || wait.title };
  else if (bad) res = { state: 'fail', card: bad.id, text: what(bad) };
  else if (ext) res = { state: 'ext', card: ext.id, text: extText(ext.ext) };
  else if (blk) res = { state: 'blocked', card: blk.id, text: blk.blockedText };
  else if (ix.over && hasPlan) { const p = ix.unread.find(c => c.by === a || agentOf(c) === a) || ix.unread[0]; res = p ? { state: 'wait', card: p.id, text: '有结果待查看' } : { state: 'idle', card: pz ? pz.id : fin ? fin.id : null, text: '' }; }
  else res = { state: 'idle', card: pz ? pz.id : fin ? fin.id : null, text: '' };
  ix.agentStates.set(a, res);
  return res;
}
let AS = { n: -1, m: {} };
const agentNow = a => { if (AS.n !== LOG.length) AS = { n: LOG.length, m: {} }; return AS.m[a] || (AS.m[a] = agentState(S, a)); };
/* 你改了一张卡，哪些 agent 要知道 */
function readersOf(c, s = V) {
  if (c.kind === 'goal' || c.kind === 'constraint' || (c.lane === 'anchor' && !c.free)) return AGENT_IDS;
  const a = agentOf(c); if (a) return [a];
  const rel = new Set();
  for (const x of Object.values(s.edges)) { const o = x.from === c.id ? x.to : x.to === c.id ? x.from : null; const b = o && s.cards[o] && agentOf(s.cards[o]); if (b) rel.add(b); }
  return rel.size ? AGENT_IDS.filter(x => rel.has(x)) : AGENT_IDS;
}
/* ---------- 顺着连线往后找：O(V+E) 用 graphOf 索引 ---------- */
const FLOW = { 影响: 1, 产出: 1, 依据: 1, 依赖: -1 };
function downstream(s, id) {
  const ix = idxOf(s), cache = ix.dsCache, hit = cache[id]; if (hit) return hit;
  const g = graphOf(s), out = [], seen = new Set([id]), q = [id];
  for (let qi = 0; qi < q.length; qi++) {
    const x = q[qi], adj = g.down[x]; if (!adj) continue;
    for (let i = 0; i < adj.length; i++) {
      const { e, id: nx } = adj[i]; if (!FLOW[e.rel] || seen.has(nx)) continue;
      const c = s.cards[nx]; if (!c) continue;
      seen.add(nx);
      if (c.kind === 'activity' || c.kind === 'result') { out.push(nx); q.push(nx); }
    }
  }
  return cache[id] = out;
}

/* ---------- 把事件翻译成一行短字 ---------- */
function listDiff(a, b, get) {
  const A = (a || []).map(get), B = (b || []).map(get), q = x => shortT(x, 12);
  const add = B.filter(x => !A.includes(x)), del = A.filter(x => !B.includes(x));
  return [...add.map(x => '+' + q(x)), ...del.map(x => '−' + q(x))].join(' ') || '顺序调整';
}
const LIST_GET = { steps: x => x.t, options: x => x.label, rejected: x => x, media: x => x.name };
/* 便签的标题是从附件名来的，不是你写的，说“改了什么”时不提它 */
const editFields = e => Object.keys(e.patch).filter(k => FIELD_ZH[k] && !(k === 'title' && !e.patch.kind && ('text' in e.patch || 'media' in e.patch)));
const OPS = {
  answer: 'question.answered', confirm: 'assumption.confirmed', reject: 'assumption.rejected', ok: 'result.accepted',
  pause: 'task.paused', resume: 'task.resumed', redo: 'task.redo', stale: 'result.stale', skip: 'impact.ignored', reopen: 'card.reopened', retry: 'task.retried', nudge: 'task.nudged', park: 'task.parked', unpark: 'task.unparked', gave: 'need.given', came: 'task.unblocked',
};
function describe(e) {
  const C = id => (V && V.cards[id]) || S.cards[id];
  const nm = id => { const c = C(id); return shortT(c ? c.title || c.text : S.names[id] || '已删除', 16); };
  const me = e.by === 'user';
  switch (e.type) {
    case 'place': {
      const c = e.card, t = shortT(c.title || c.text, 24);
      return [me ? 'card.added' : c.kind === 'question' ? 'board.ask' : 'board.place', t];
    }
    case 'edit': {
      const fs = editFields(e);
      const d = fs.map(f => LIST_GET[f] ? `${FIELD_ZH[f]} ${listDiff(e.before && e.before[f], e.patch[f], LIST_GET[f])}` : FIELD_ZH[f]).join('、');
      return [me ? 'card.edited' : 'board.update', `${nm(e.id)}：${d || ('tone' in e.patch ? '颜色' : '类型')}`];
    }
    case 'update': {
      const p = e.patch;
      if (me) return [OPS[e.op] || 'card.updated', e.op === 'answer' ? shortT(p.title, 24) : nm(e.id)];
      const bits = [];
      if (p.progress != null) bits.push(Math.round(p.progress * 100) + '%');
      if (p.status) bits.push({ running: '开始', waiting: '等待决策', blocked: '等待中', done: '完成', superseded: '已取代', active: '恢复', paused: '暂停', failed: '出错' }[p.status] || '');
      if (p.impact) bits.push(`影响 ${p.impact.ids.length} 张`);
      if (p.doneLine) bits.push(shortT(p.doneLine, 18));
      return ['board.update', [nm(e.id), ...bits.filter(Boolean)].join(' · ')];
    }
    case 'ack': return ['board.ack', nm(e.id)];
    case 'suggest': return ['board.suggest', `${nm(e.id)}：${FIELD_ZH[e.field]}`];
    case 'suggestion': return [e.ok ? 'suggestion.accepted' : 'suggestion.declined', nm(e.id)];
    case 'relane': return [me ? 'card.moved' : 'board.file', `${nm(e.id)} → ${(S.meta[e.lane] || { title: '' }).title}`];
    case 'move': return ['card.moved', nm(e.id)];
    case 'link': return [me ? 'link.added' : 'board.link', relText(e.rel, `「${nm(causeOf(e))}」`, `「${nm(fruitOf(e))}」`)];
    case 'relink': return ['link.changed', e.rel || '反向'];
    case 'unlink': return [me ? 'link.removed' : 'board.unlink', `${nm(e.from)} ✕ ${nm(e.to)}`];
    case 'lane': return ['paused' in e.patch ? (e.patch.paused ? 'agent.paused' : 'agent.resumed') : 'lane.renamed', (S.meta[e.lane] || { title: '' }).title];
    case 'tell': return ['board.tell', `${TELL[e.k][0]}：${shortT(mdPlain(e.text), 26)}`];
    case 'told': return [e.st === 'new' ? 'notice.reopened' : 'notice.read', e.how || (S.tells[e.nid] ? TELL[S.tells[e.nid].k][0] : '')];
    case 'policy': return ['policy.changed', `${TELL[e.k][0]} → ${POL.find(p => p[0] === e.v)[1]}`];
    case 'stance': return ['stance.changed', `关注级别 → ${STANCE[e.v || 'reg'][0]}`];
    case 'call': return ['reminder.set', shortT(e.text || nm(e.id), 24)];
    case 'called': return [e.st === 'wait' ? 'reminder.moved' : 'reminder.done', shortT((S.calls[e.cid] || {}).text || '', 24)];
    case 'okd': return ['card.reviewed', nm(e.id)];
    case 'crit': return ['goal.criterion', `${shortT(e.k, 18)}${e.v ? '：暂不处理' : ''}`];
    case 'comment': return [me ? 'comment.added' : 'board.reply', shortT(e.text, 34)];
    case 'thread': return [e.patch.gone ? 'comment.removed' : e.patch.status === 'resolved' ? 'comment.resolved' : 'comment.reopened', shortT((S.threads[e.tid] || { msgs: [{}] }).msgs[0].text, 24)];
    case 'remove': return ['card.removed', nm(e.id)];
    case 'restore': return ['card.restored', nm(e.id)];
  }
  return [e.type, ''];
}

/* 每种动作的图标，历史和调用记录里用 */
const OP_IC = { answer: 'decision', confirm: 'check', reject: 'x', ok: 'check', pause: 'pause', resume: 'play', redo: 'again', stale: 'again', skip: 'x', reopen: 'undo', retry: 'again', nudge: 'play', park: 'park', unpark: 'undo', gave: 'need', came: 'play' };
function verbIc(e) {
  const me = e.by === 'user', p = e.patch || {};
  switch (e.type) {
    case 'place': return !me && ['question', 'result', 'assumption'].includes(e.card.kind) ? e.card.kind : 'plus';
    case 'edit': return p.kind ? 'convert' : 'edit';
    case 'update': return me ? OP_IC[e.op] || 'edit' : p.impact ? 'warn' : { running: 'play', waiting: 'question', blocked: 'wait', done: 'done', paused: 'pause', failed: 'failed', superseded: '取代', active: 'undo', confirmed: 'check' }[p.status] || 'activity';
    case 'suggestion': return e.ok ? 'check' : 'x';
    case 'lane': return 'paused' in p ? (p.paused ? 'pause' : 'play') : 'edit';
    case 'thread': return p.gone ? 'trash' : p.status === 'open' ? 'undo' : 'check';
  }
  if (e.type === 'tell') return e.k;
  return { stance: 'policy', call: 'later', called: 'check', okd: 'check2', crit: 'crit', told: 'seen', policy: 'policy', ack: 'seen', suggest: 'suggest', relane: 'send', move: 'drag', link: 'rel', relink: 'flip', unlink: 'unlink', comment: 'comment', remove: 'trash', restore: 'undo' }[e.type] || 'info';
}
const OP_ZH = { answer: '决策', confirm: '确认', reject: '否决', ok: '认可', pause: '暂停', resume: '继续', redo: '重做', stale: '待重做', skip: '忽略', reopen: '重新打开', retry: '重试', nudge: '催办', park: '搁置', unpark: '恢复', gave: '已提供', came: '继续', heard: '更正来源' };
function verb(e) {
  const me = e.by === 'user', p = e.patch || {};
  switch (e.type) {
    case 'place': return me ? '新建' : { goal: '启动', constraint: '约束', plan: '安排任务', decision: '决策', question: '提问', result: '提交结果', assumption: '假设', note: '便签' }[e.card.kind] || '新增卡片';
    case 'edit': return p.kind ? '转换类型' : '修改';
    case 'update':
      if (me) return OP_ZH[e.op] || '修改';
      if (p.impact) return '标记影响';
      return { running: '开始', waiting: '等待决策', blocked: '等待中', done: '完成', paused: '暂停', failed: '出错', superseded: '作废', active: '恢复', confirmed: '已更正' }[p.status] || (p.progress != null ? '进度' : '更新');
    case 'ack': return '已读';
    case 'suggest': return '建议';
    case 'suggestion': return e.ok ? '采纳' : '忽略';
    case 'relane': return me ? '移动' : '归类';
    case 'move': return '移动';
    case 'tell': return '知会';
    case 'told': return e.st === 'new' ? '重新查看' : '已知悉';
    case 'policy': case 'stance': return '调整规则';
    case 'call': return '设置提醒';
    case 'called': return e.st === 'wait' ? '延后提醒' : '已提醒';
    case 'okd': return '已复核';
    case 'crit': return '调整标准';
    case 'link': return '新增关联';
    case 'relink': return '修改关联';
    case 'unlink': return '解除关联';
    case 'lane': return 'paused' in p ? (p.paused ? '暂停' : '继续') : '重命名';
    case 'comment': return me ? '评论' : '回复';
    case 'thread': return p.gone ? '删除评论' : p.status === 'open' ? '重新打开' : '解决';
    case 'remove': return '删除';
    case 'restore': return '恢复';
  }
  return '';
}

/* ---------- 布局：每个 agent 一条工作线，从左往右按先后排 ---------- */
const LX = 384, PAD = 24, TOP = 62, GAP = 26, LGAP = 50;
const ANCHOR = { x: 0, w: 344, gap: 16 };
/* 字多的卡宽一点。一行二十来个字最好读，再宽就要来回找行头 */
const TLEN = new WeakMap();
function textLen(c) {
  const o = TLEN.get(c); if (o && o.v === c.v) return o.n;
  const n = Math.max(0, ...[c.why, c.context, c.ext && c.ext.note, c.look, c.sub, c.text, c.mind, c.kind === 'activity' && c.status === 'done' ? c.doneLine : '', ...(c.kind === 'question' ? (c.options || []).map(x => (x.detail || '') + x.label) : []), ...tellsOf(V || S, c.id).map(t => t.text)].filter(Boolean).map(x => mdPlain(x).length));
  TLEN.set(c, { v: c.v, n }); return n;
}
const TASKW = 244;   // 任务从待开始到完成都一样宽：状态变了，右边的卡不跟着左右挪
const WIDTH = { goal: 296, constraint: 296, decision: 232, question: 304, assumption: 236, result: 316, note: 226 };
function cardW(c) {
  if (c.kind === 'note') return noteW(c);
  if (EDIT && EDIT.id === c.id) return Math.max(c.kind === 'question' ? 360 : 300, c.lane === 'anchor' && !c.free ? 296 : 0);
  if (c.lane === 'anchor' && !c.free) return 296;
  if (isTask(c)) { const n = Math.max(0, ...[c.sub, c.ext && c.ext.note, c.mind].filter(Boolean).map(x => mdPlain(x).length)); return n > 130 ? 372 : n > 64 ? 324 : TASKW; }
  const w = c.kind === 'result' && !c.metrics && !c.chart ? 250 : WIDTH[c.kind] || 260, n = textLen(c);
  return n > 130 ? Math.max(w, 372) : n > 64 ? Math.max(w, 324) : n > 30 ? Math.max(w, 268) : w;
}
let POS = {}, HGT = {}, FRAME_W = 2000, ANCHOR_H = 1200;
let HN = {};                       // 卡片在近景下的高度：布局只认它，缩放时位置才不会跳
let LB = {}, TILE = {};            // 每条线的位置和高度、线尾“＋”的位置
const nh = id => HN[id] || 120;
/* 行高：长得快、缩得慢。一件做完、下一件马上开始，中间那一下不收，下面几行就不会先上去再下来。
   你自己刚动过（收起、删除、编辑）引起的变化立刻生效 */
let TOUCHED = 0; const REST = 20e3;
function laneH(k, need) {
  const L = B.rest || (B.rest = {}), x = L[k], now = Date.now(); if (!x || need >= x.h || !live() || now - TOUCHED < 1200 || !B.shown) { L[k] = { h: need, low: 0 }; return need; }
  if (!x.low) { x.low = now; later(scheduleRender, REST + 50); } else if (now - x.low >= REST) { L[k] = { h: need, low: 0 }; return need; } return x.h;
}
const LAYOUT_CACHE = new WeakMap();
function layout(s) {
  const fl = B.fl, rev = s._rev || 0, hnRev = B.hnRev || 0, ed = (EDIT && EDIT.id) || '';
  const c = LAYOUT_CACHE.get(s);
  if (c && c.rev === rev && c.fl === fl && c.hnRev === hnRev && c.ed === ed && c.lv === LANE_VER && !B._restPending) {
    LB = c.LB; TILE = c.TILE; ANCHOR_H = c.ANCHOR_H; FRAME_W = c.FRAME_W; return c.P;
  }
  const P = {}, flow = fl.flow; let restPending = false;
  // 收着的卡和代表它们的那一叠放在同一处，连线自然就接到那一叠上
  const put = (it, x, y, w) => { P[it.id] = { x, y, w }; if (it.k === 'stack' || it.k === 'bar') for (const id of it.ids) P[id] = { x, y, w, in: it.id }; };
  let y = TOP;
  for (const it of flow.anchor) { put(it, ANCHOR.x + PAD, y, itemW(s, it)); y += nh(it.id) + ANCHOR.gap; }
  TILE.anchor = { x: ANCHOR.x + PAD, y, w: 296, h: 42 };
  const anchorEnd = y + 42 + PAD;
  let ly = 0, maxX = LX + 900;
  for (const k of LANE_KEYS) {
    if (flow[k][0] && flow[k][0].k === 'bar') {   // 整行收起：只剩标题和一排小色块
      const it = flow[k][0], w = itemW(s, it); put(it, LX + 300, ly + 14, w);
      TILE[k] = { x: LX + 300 + w, y: ly + 14, w: 0, h: 30 }; LB[k] = { y: ly, h: 58 }; ly += 58 + 26; maxX = Math.max(maxX, LX + 360 + w); continue;
    }
    let x = LX + PAD, mh = 0;
    for (const it of flow[k]) { const w = itemW(s, it); put(it, x, ly + TOP, w); x += w + (it.k === 'grip' ? 12 : GAP); mh = Math.max(mh, nh(it.id)); }
    TILE[k] = { x, y: ly + TOP, w: 92, h: 72 };
    LB[k] = { y: ly, h: laneH(k, flow[k].length ? Math.max(LANE_DEF[k].min, TOP + mh + 40) : 160) };   // 没活的线矮一点
    if (B.rest && B.rest[k] && B.rest[k].low) restPending = true;
    ly += LB[k].h + LGAP;
    maxX = Math.max(maxX, x + 92 + 60);
  }
  for (const id in s.cards) { const c = s.cards[id]; if (c.free) P[id] = { x: c.x, y: c.y, w: cardW(c) }; }
  const end = LB[last(LANE_KEYS)], bottom = end.y + end.h;
  TILE['+'] = { x: LX, y: bottom + 22, w: 132, h: 40 };
  ANCHOR_H = Math.max(bottom, anchorEnd);
  FRAME_W = Math.max(maxX, ANCHOR_H * 1.86) - LX;      // 看板大致保持宽屏比例，摆在一起才整齐
  B._restPending = restPending;
  LAYOUT_CACHE.set(s, { rev, fl, hnRev, ed, lv: LANE_VER, P, LB: { ...LB }, TILE: { ...TILE }, ANCHOR_H, FRAME_W });
  return P;
}
const frameBox = k => k === 'anchor' ? { x: ANCHOR.x, y: 0, w: ANCHOR.w, h: ANCHOR_H } : { x: LX, y: LB[k].y, w: FRAME_W, h: LB[k].h };
