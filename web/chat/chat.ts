import {
  cameTask,
  doFirst,
  gaveNeed,
  giveTo,
  nudgeTask,
  parkTask,
  pauseAgent,
  pauseTask,
  redoTask,
  resumeTask,
  retryTask,
  userAnswer,
  userAssume,
  userReview,
} from '../../core/actions.ts';
import { agentState } from '../../core/agents.ts';
import { chatDecide, chatTask } from '../../core/answers/act.ts';
import { lateAnswer, think } from '../../core/answers/answer.ts';
import { agentRow, askIdeas, sayNow } from '../../core/answers/board.ts';
import { plainQ } from '../../core/answers/oral.ts';
import { isRecall, wallRecall } from '../../core/answers/recall.ts';
import { RX, WHOLE_Q } from '../../core/answers/text.ts';
import { addCall } from '../../core/calls.ts';
import { oneLine, what } from '../../core/cards.ts';
import { allBoards, app, board, inBoard, later, live, nameOf } from '../../core/context.ts';
import { graphOf, isAsk, openTask, SRC } from '../../core/graph.ts';
import { bIcon, icon } from '../../core/icons.ts';
import { inboxItems } from '../../core/inbox.ts';
import { kindInfo } from '../../core/labels.ts';
import { act, emit, setRead } from '../../core/log.ts';
import { agentOf } from '../../core/lookup.ts';
import { bare, md, mdi } from '../../core/md.ts';
import { dayDiff, dayKey, fmtShort, fmtThen, inDay } from '../../core/time.ts';
import { did, undoBoard } from '../../core/undo.ts';
import { clamp, esc, last, uid } from '../../core/util.ts';
import { parseWhen } from '../../core/when.ts';
import { focusCard, inView } from '../canvas/camera.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { saveSoon } from '../canvas/folds.ts';
import { exitHistory } from '../canvas/timeline.ts';
import { $ } from '../dom.ts';
import { drawerOpen, openDrawer } from '../drawer/drawer.ts';
import { openFile } from '../drawer/file.ts';
import { autosize } from '../edit/form.ts';
import { CALM } from '../env.ts';
import { closeLens, keyed, openLens, renderLens } from '../lens/lens.ts';
import { todoKey } from '../lens/todo.ts';
import { liveRelay } from '../live/live.ts';
import { DIRTY } from '../main/boot.ts';
import { av, MOOD_OF } from '../mates/face.ts';
import { openMenu, rechooseMenu } from '../popover/menu.ts';
import { closePop } from '../popover/pop.ts';
import { openThread } from '../popover/thread.ts';
import { ui } from '../state.ts';
import { put } from '../store/store.ts';
import { solid } from '../ui/icon.ts';
import { setHTML, setText } from '../ui/patch.ts';
import { say, toast } from '../ui/toast.ts';
import { goMark } from '../views/away.ts';
import { startRound } from '../views/brief.ts';
import { closeHelp } from '../views/help.ts';
import { peek, startTour } from '../views/tour.ts';
import { unshelve } from '../wall/manage.ts';
import { activate, switchTo } from '../wall/switch.ts';
import { askReal } from './model.ts';

export const CH = { q: '', ctx: [], to: null, run: null, fresh: {} }; // 没发的字、拖进来的卡、指名问谁、正在答的、没看的条数

const CHAT_U = new Map(); // 哪条回答照做了什么，好让你就地撤销

export const chatList = () => (app.mode === 'wall' && !ui.lens ? ui.wallChat : board.chat);

export const chatOpen = () => drawerOpen() && ui.drawerTab === 'chat';

/* 现在问的是哪张。点了别的卡、待处理翻到下一件，就跟着换；不然一直是刚才那张，接着问不用重新指 */
const chatSig = () =>
  ui.lens && ui.lens.k === 'tale'
    ? ui.lens.id
    : ui.lens && ui.lens.k === 'todo' && ui.lens.tab === 'act' && ui.lens.cur
      ? ui.lens.cur.startsWith(board.id + '/')
        ? ui.lens.cur.split('/')[1]
        : null
      : !ui.lens && app.mode === 'board'
        ? board.sel
        : null;

function chatCtx() {
  const s = chatSig();
  if (s !== CH.sig) {
    CH.sig = s;
    if (s && board.state.cards[s]) CH.ctx = [s];
  }
  return (CH.ctx = CH.ctx.filter((id) => board.state.cards[id]));
}

/* 从任何地方打开。q：打开就问；ctx：带着哪张卡；to：问谁 */
export function openChat(o = {}) {
  if (!app.started || app.inBack) return;
  if (!live()) exitHistory();
  if (ui.help) closeHelp();
  closePop();
  if (o.b && app.boards[o.b] && app.boards[o.b] !== board) activate(app.boards[o.b]);
  chatCtx();
  if (o.ctx) CH.ctx = o.ctx.filter((id) => board.state.cards[id]).slice(0, 3);
  if (o.to !== undefined) CH.to = o.to;
  const was = chatOpen();
  openDrawer('chat');
  if (o.q) {
    ask(o.q);
    return;
  }
  const t = $('#ch-q');
  if (t && innerWidth > 760) setTimeout(() => t.focus({ preventScroll: true }), was ? 0 : 60);
  if (o.ctx && o.ctx[0] && app.mode === 'board' && !ui.lens && !inView(o.ctx[0], 10))
    later(() => focusCard(o.ctx[0], false), 260);
}

export const chatPush = (m) => {
  const L = chatList();
  L.push(m);
  if (L.length > 160) L.splice(0, L.length - 160);
  keepChat();
  return m;
};

export const keepChat = () => {
  ui.hurry = true;
  if (app.mode === 'wall' && !ui.lens) saveSoon();
  else DIRTY.add(board.id);
};

const lastAns = () => [...chatList()].reverse().find((m) => m.a);

export function ask(text, o = {}) {
  text = String(text || '').trim();
  if (!text || CH.run) return;
  if (!live()) exitHistory();
  // “待处理”里正看着别的看板的事：先换到那块看板再问
  if (ui.lens && ui.lens.k === 'todo' && ui.lens.cur) {
    const b = app.boards[ui.lens.cur.split('/')[0]];
    if (b && b !== board) activate(b);
  }
  if (o.ctx) CH.ctx = o.ctx;
  const ctx = WHOLE_Q.test(plainQ(text)) ? [] : chatCtx().slice(),
    prev = lastAns(),
    past = (prev && prev.a.read) || [],
    u = chatPush({ id: uid('m'), by: 'user', at: Date.now(), text, ctx });
  CH.ctx = ctx.slice();
  CH.q = '';
  CH.jump = null;
  const t = $('#ch-q');
  if (t) {
    t.value = '';
    autosize(t);
  }
  if (ui.realModel && ui.model) {
    askReal(text, ctx, u);
    return;
  }
  const n0 = board.undo.length,
    a = app.mode === 'wall' && !ui.lens ? thinkWall(text) : think(text, ctx, CH.to, past),
    m = chatPush({
      id: uid('m'),
      re: u.id,
      by: a.who,
      at: Date.now() + 1,
      a,
      st: a.ran || CALM ? 'say' : 'look',
      n: 0,
    });
  if (a.ran && board.undo.length > n0) CHAT_U.set(m.id, last(board.undo));
  CH.to = null;
  renderChat();
  chatDown(u.id);
  if (m.st === 'look') lookAround(m);
  else settleAns(m);
}

/* 先在白板上把要看的几张扫一眼，再说话：它看了哪里，你看得见 */
function lookAround(m) {
  const ids = (m.a.read || []).filter((id) => board.state.cards[id]).slice(0, 4),
    step = () => {
      if (m.st !== 'look') return;
      if (m.n >= Math.max(1, ids.length)) {
        m.st = 'say';
        peek([]);
        renderChat();
        settleAns(m);
        return;
      }
      m.now = ids[m.n] || null;
      peek(ids[m.n] && app.mode === 'board' && !ui.lens ? [ids[m.n]] : []);
      m.n++;
      renderChat();
      later(step, ids.length > 1 ? 230 : 380);
    };
  step();
}

function settleAns(m) {
  later(() => {
    m.st = 'done';
    keepChat();
  }, 900);
  if (m.a.auto === 'walk') later(() => startTour(m.a.walk, m.by), 500);
  if (m.a.wait) waitLate(m);
}

/* 白板答不上来的，转给干活的那个；它停着就等它继续 */
export function waitLate(m) {
  if (app.live) return liveRelay(m);
  const w = m.a.wait;
  later(function go() {
    if (!w || m.a.got || !board.chat.includes(m)) return;
    if ((board.state.meta[w.to] || {}).paused || !live()) {
      later(go, 2500);
      return;
    }
    m.a.got = 1;
    const r = lateAnswer(w);
    const lm = { id: uid('m'), re: m.re, by: r.who, at: Date.now(), a: r, st: 'say', late: 1 };
    board.chat.push(lm);
    later(() => {
      lm.st = 'done';
    }, 1500);
    DIRTY.add(board.id);
    if (!app.inBack && chatOpen()) {
      renderChat();
      const L = $('#pane-chat .ch-l'),
        el = [...L.children].find((e) => e.dataset.key === lm.id) || L.lastChild;
      if (el.offsetTop > L.scrollTop + L.clientHeight - 60) {
        CH.jump = { k: el.dataset.key, a: r.who };
        renderChat();
      }
      return;
    }
    chatPing(board, r.who, r.lead);
  }, 5200);
}

export function chatPing(b, who, body) {
  CH.fresh[b.id] = (CH.fresh[b.id] || 0) + 1;
  toast({
    by: who,
    at: app.inBack || b !== board || app.mode === 'wall' ? b.name : '',
    b,
    ic: 'chat',
    c: 'var(--ink2)',
    title: '已回复',
    body: oneLine(bare(body), 60),
    go: () => {
      if (b !== board || app.mode === 'wall') switchTo(b, { fit: true, done: () => openChat() });
      else openChat();
    },
  });
  chatBadge();
}

/* 回答里的按钮：都是你点了才算数，都能撤销 */
function chatDo(m, x) {
  const c = board.state.cards[x.id],
    n0 = board.undo.length;
  if (x.id && !c && x.k !== 'task') {
    say('该卡片已不存在');
    return;
  }
  if (x.k === 'again' || x.k === 'sim') {
    const u = chatList().find((y) => y.id === m.re);
    if (x.k === 'sim') {
      ui.realModel = false;
      put('agent-board/real', false);
    }
    x.did = 1;
    if (u) ask(u.text, { ctx: u.ctx.filter((id) => board.state.cards[id]) });
    return;
  }
  if (x.k === 'round') {
    startRound();
    return;
  }
  if (x.k === 'mark') {
    goMark();
    return;
  }
  if (x.k === 'check') {
    openLens('todo', { tab: 'check' });
    return;
  }
  if (x.k === 'call') {
    const v = JSON.parse(x.v);
    addCall({ id: c ? x.id : null, text: v.text || '', at: v.at, mine: !!v.text });
    x.did = 1;
    CHAT_U.set(m.id, last(board.undo));
    say(`已设置，${fmtThen(v.at)} 提醒`, true);
    keepChat();
    renderChat();
    return;
  }
  if (x.k === 'walk') return startTour(m.a.walk, m.by);
  if (x.k === 'relay') {
    const a = board.agentIds.includes(x.a) ? x.a : (c && agentOf(c)) || board.agentIds[0];
    x.did = 1;
    m.a.wait = { to: a, q: x.v, id: x.id };
    m.a.got = 0;
    waitLate(m);
    say(`已转交给${nameOf(a)}`);
    keepChat();
    renderChat();
    return;
  }
  if (x.k === 'wake') {
    if (board.state.meta[x.v] && board.state.meta[x.v].paused) pauseAgent(x.v);
    x.did = 1;
    CHAT_U.set(m.id, last(board.undo));
    renderChat();
    return;
  }
  if (x.k === 'lens') return openLens(x.v, { cur: ' ' });
  if (x.k === 'todo')
    return openLens('todo', {
      cur: todoKey(board, inboxItems(board.state).find((i) => i.id === x.id) || { id: x.id, k: '' }),
    });
  if (x.k === 'tale') return openLens('tale', { id: x.id });
  if (x.k === 'file') return openFile(x.id, x.v);
  if (x.k === 'menu' || x.k === 'rechoose') {
    if (ui.lens) closeLens(true);
    switchTo(board, {
      card: x.id,
      done: () =>
        x.k === 'menu'
          ? openMenu(
              { card: x.id },
              board.agentIds
                .filter((a) => a !== agentOf(board.state.cards[x.id]))
                .map((a) => ({
                  a,
                  t: '转交给' + nameOf(a),
                  f: () => giveTo(x.id, a),
                })),
              'give' + x.id,
            )
          : rechooseMenu(x.id),
    });
    return;
  }
  if (x.k === 'answer') {
    if (!isAsk(c)) {
      say('该事项已决定');
      return;
    }
    userAnswer(x.id, x.v);
  }
  if (x.k === 'gave' && isAsk(c)) gaveNeed(x.id);
  if (x.k === 'retry') retryTask(x.id, x.v);
  if (x.k === 'nudge') nudgeTask(x.id, 1);
  if (x.k === 'came') cameTask(x.id);
  if (x.k === 'resume' && c.status === 'paused') resumeTask(x.id);
  if (x.k === 'pause' && c.kind === 'activity' && c.status === 'running') pauseTask(x.id);
  if (x.k === 'unpark') parkTask(x.id, false);
  if (x.k === 'park' && openTask(c)) parkTask(x.id);
  if (x.k === 'first' && c.kind === 'plan') doFirst(x.id);
  if (x.k === 'redo') redoTask(x.id);
  if (x.k === 'ok') userReview(x.id, 'ok');
  if (x.k === 'assume' && c.status === 'open') {
    if (x.v) userAssume(x.id, true);
    else {
      act('reject', x.id, { status: 'rejected' });
      did(
        '否决',
        () => act('reopen', x.id, { status: 'open' }),
        () => act('reject', x.id, { status: 'rejected' }),
      );
      openThread({ card: x.id, ph: '如何调整？' });
    }
  }
  if (x.k === 'give' && c && board.state.meta[x.v]) giveTo(x.id, x.v);
  if (x.k === 'task') {
    const a = board.state.meta[x.a] && board.agentIds.includes(x.a) ? x.a : (c && agentOf(c)) || board.agentIds[0];
    chatTask(x.v, a, c);
    say('已分配给' + nameOf(a), true);
  }
  if (x.k === 'decide' || x.k === 'rule') {
    chatDecide(x.v, x.k === 'rule' ? 'constraint' : 'decision');
    say(x.k === 'rule' ? '已保存为约束' : '已保存为决策', true);
  }
  x.did = 1;
  if (board.undo.length > n0) CHAT_U.set(m.id, last(board.undo));
  keepChat();
  app.wallDirty = true;
  renderChat();
  if (ui.lens) renderLens();
}

export const plainAns = (m) =>
  m.a.text
    ? bare(m.a.text)
    : [m.a.lead, ...(m.a.p || []), ...(m.a.rows || []).map((r) => '· ' + r.t + (r.d ? '，' + r.d : '')), m.a.foot]
        .filter(Boolean)
        .map(bare)
        .join('\n');

/* 值得留下的：连问带答，变成那张卡上的一条评论 */
function chatKeep(m) {
  const u = chatList().find((x) => x.id === m.re),
    id = (u && u.ctx[0]) || (m.a.read || [])[0];
  if (!board.state.cards[id]) return;
  const tid = uid('t');
  emit({ type: 'comment', by: 'user', tid, text: u.text, card: id, lane: null, part: null, label: null, to: null });
  emit({ type: 'comment', by: board.agentIds.includes(m.by) ? m.by : 'board', tid, text: plainAns(m) });
  setRead(tid, 2);
  m.kept = 1;
  const go = (v) => emit({ type: 'thread', by: 'user', tid, patch: { gone: v } });
  did(
    '保存到卡片',
    () => go(true),
    () => go(false),
  );
  say(`已保存到「${what(board.state.cards[id])}」`, true);
  keepChat();
  renderChat();
}

/* ---------- 画出来 ---------- */
const chChip = (id, x) => {
  const c = board.state.cards[id];
  return c
    ? `<span class="ch-k" data-focus="${id}" title="${esc(c.title || oneLine(c.text, 40))}">${icon(kindInfo(c)[0])}<b>${esc(what(c))}</b>${x ? `<button class="mini" data-chx="${id}" title="移除此卡片">${icon('x')}</button>` : ''}</span>`
    : '';
};

function chRow(m, r, i) {
  const x = r.act,
    off = x && (x.did || !isAsk(board.state.cards[x.id])),
    chosen = x && board.state.cards[x.id] && board.state.cards[x.id].answer === x.v && !isAsk(board.state.cards[x.id]);
  return `<div class="cr${r.tone ? ' ' + r.tone : ''}${chosen ? ' chosen' : ''}"${r.id && !r.b ? ` data-focus="${r.id}"` : ''}${r.b ? ` data-chb="${r.b}/${r.id || ''}"` : ''} style="--i:${i}">${r.a ? av(r.a, true) : r.n ? `<i class="cr-n">${r.n}</i>` : `<span class="cr-i">${icon(r.ic || 'go')}</span>`}<div><p>${mdi(r.t)}${r.star ? `<em title="推荐">${solid('star')}</em>` : ''}</p>${r.d ? `<small>${mdi(r.d)}</small>` : ''}</div>${x ? `<button class="btn${r.star && !off ? ' on' : ''}" data-chr="${i}" data-m="${m.id}" ${off ? 'disabled' : ''}>${chosen ? icon('check') + '已决定' : x.t}</button>` : ''}</div>`;
}

function ansHTML(m, tail) {
  const a = m.a,
    who = board.agentIds.includes(m.by) ? m.by : 'board',
    read = (a.read || []).filter((id) => board.state.cards[id]),
    u = CHAT_U.get(m.id),
    un = u && last(board.undo) === u;
  const nm = `<header>${av(who, true)}<b>${m.by === 'board' ? '白板' : esc(nameOf(who))}</b>${m.real ? `<span class="ch-m">${icon('Sparkles')}真实模型</span>` : ''}${m.st === 'look' ? `<span class="ch-l1">${m.now && board.state.cards[m.now] ? `正在查看「${esc(what(board.state.cards[m.now]))}」` : '思考中'}<i class="dots"><i></i><i></i><i></i></i></span>` : CH.run && CH.run.id === m.id ? '<span class="ch-l1"><i class="dots"><i></i><i></i><i></i></i></span>' : read.length ? `<button class="ch-r" data-chsee="${m.id}" title="依据" data-why="回答所参考的卡片">参考 ${read.length} 张卡片${icon(m.see ? 'upc' : 'down')}</button>` : ''}</header>`;
  if (m.st === 'look' && !a.text) return nm;
  const s =
    a.text != null
      ? `<div class="md">${md(a.text)}</div>`
      : `<p class="ch-lead">${mdi(a.lead)}</p>${(a.p || []).map((x) => `<div class="md">${md(x)}</div>`).join('')}${a.rows && a.rows.length ? `<div class="crs">${a.rows.map((r, i) => chRow(m, r, i)).join('')}</div>` : ''}${a.foot ? `<p class="ch-foot">${mdi(a.foot)}</p>` : ''}`;
  const walk =
      a.walk &&
      a.walk.length > 1 &&
      !(a.acts || []).some((x) => x.k === 'walk') &&
      m.st !== 'look' &&
      !(a.auto && m.st !== 'done'),
    card = read.length && !m.kept && !a.ran && !m.wall;
  return (
    nm +
    (m.see ? `<div class="ch-see">${read.map((id) => chChip(id)).join('')}</div>` : '') +
    `<div class="ch-s">${s}</div>` +
    ((a.acts || []).length || un
      ? `<div class="acts">${(a.acts || []).map((x, i) => `<button class="btn" data-cha="${i}" data-m="${m.id}"${typeof x.v === 'string' && ['relay', 'task', 'decide', 'rule'].includes(x.k) ? ` title="${esc(x.t)}" data-why="${esc(x.v)}"` : ''} ${x.did ? 'disabled' : ''}>${icon(x.did ? 'check' : x.ic || 'go')}${esc(x.t)}</button>`).join('')}${un ? `<button class="btn" data-chun="${m.id}">${icon('undo')}撤销</button>` : ''}</div>`
      : '') +
    (m.st === 'look' || a.err || (CH.run && CH.run.id === m.id)
      ? ''
      : `<div class="ch-t">${walk ? `<button data-chwalk="${m.id}">${icon('tour')}${a.auto ? '重新浏览' : '在白板中定位'}</button>` : ''}${card ? `<button data-chkeep="${m.id}" title="保存到卡片" data-why="将问答保存为该卡片的评论">${icon('mark')}保存到卡片</button>` : ''}<button data-chcopy="${m.id}" title="复制">${icon('copy')}</button></div>`) +
    (tail && m.st !== 'look' && (a.next || []).length
      ? `<div class="ch-nx">${a.next
          .slice(0, 3)
          .map((x) => `<button data-chq="${esc(x)}">${esc(x)}</button>`)
          .join('')}</div>`
      : '')
  );
}

function chatHTML0() {
  const wall = app.mode === 'wall' && !ui.lens,
    ids = wall
      ? allBoards()
          .flatMap((b) => b.agents.map((a) => [b, a.id]))
          .slice(0, 5)
      : board.agentIds.slice(0, 5).map((a) => [board, a]),
    now = wall ? wallNow() : sayNow(),
    has = wall || Object.keys(board.state.cards).length;
  return `<div class="ch-0"><div class="ch-fs">${ids.map(([b, a]) => inBoard(b, () => av(a, false, '', MOOD_OF[agentState(board.state, a).state]))).join('')}</div><h3>${wall ? '向所有看板提问' : '就当前看板提问'}</h3><p>${mdi(now)}</p>${has && !wall ? `<button class="btn on" data-chq="引导浏览">${icon('tour')}引导浏览</button>` : ''}${ui.model && !ui.realModel ? `<button class="btn" data-chreal="1" title="使用真实模型" data-why="使用本机 magpie 中的模型回答，将消耗少量额度">${icon('Sparkles')}使用真实模型</button>` : ''}</div>`;
}

export function renderChat(force) {
  if (chatOpen()) CH.fresh[app.mode === 'wall' ? '*' : board.id] = 0;
  chatBadge();
  if (!chatOpen()) return;
  const P = $('#pane-chat');
  if (!P._ch) {
    P._ch = 1;
    P.innerHTML = `<div class="ch-l"></div><div class="ch-c"><div class="ch-i"></div><div class="ch-b"><div class="ch-x"></div><textarea id="ch-q" rows="1" placeholder="输入问题或修改要求" aria-label="对话"></textarea><div class="ch-f"></div></div></div>`;
    $('#ch-q').value = CH.q;
    autosize($('#ch-q'));
  }
  const [L, C] = P.children,
    list = chatList(),
    wall = app.mode === 'wall' && !ui.lens,
    key = wall ? '*' : board.id,
    secs = [],
    by = {};
  for (const m of list) {
    if (m.by === 'user') {
      const s = { u: m, as: [] };
      secs.push(s);
      by[m.id] = s;
    } else if (by[m.re]) {
      if (m.late && by[m.re] !== last(secs)) secs.push({ u: by[m.re].u, as: [m], k: m.id });
      else by[m.re].as.push(m);
    }
  }
  const bot = L.scrollHeight - L.scrollTop - L.clientHeight < 60,
    head = (s) => (s.k ? s.as[0] : s.u),
    day = (s) => dayKey(head(s).at);
  if (L._k !== key) {
    L._k = key;
    L.innerHTML = '';
  }
  const fin = last(secs);
  keyed(L, [
    {
      key: 'top',
      cls: 'ch-top',
      html: list.length ? `<button class="lnk" data-chclear="1">${icon('trash')}清空对话</button>` : chatHTML0(),
    },
    ...secs.map((s, i) => ({
      key: s.k || s.u.id,
      cls: 'ex' + (s === fin ? ' tail' : ''),
      html:
        (i === 0 || day(s) !== day(secs[i - 1])
          ? `<div class="ch-d">${dayDiff(head(s).at) ? fmtShort(head(s).at) : '今天'}</div>`
          : '') +
        (s.k
          ? `<div class="ch-q0">${icon('回应')}<span>你的提问：${esc(oneLine(s.u.text, 40))}</span></div>`
          : `<div class="ch-u">${s.u.ctx.map((id) => chChip(id)).join('')}<p>${esc(s.u.text)}</p></div>`) +
        s.as
          .map(
            (m, j) =>
              `<article class="ch-a st-${m.real && m.st === 'say' ? 'live' : m.st}${m.late && !s.k ? ' late' : ''}">${ansHTML(m, s === fin && j === s.as.length - 1)}</article>`,
          )
          .join(''),
    })),
  ]);
  if (force || (bot && !CH.hold)) {
    const el = L.lastChild;
    if (el && el.classList.contains('ex') && el.offsetHeight < L.clientHeight) L.scrollTop = L.scrollHeight;
  }
  // 底下：现在问的是哪张、谁来答、换不换真模型
  const ctx = chatCtx(),
    c = board.state.cards[ctx[0]],
    lu = fin && fin.u,
    show = !list.length || (c && !(lu && lu.ctx.includes(c.id))),
    ideas = wall
      ? [
          ['今日应优先查看哪个看板？', 'tour'],
          ['我近期处理了哪些内容？', 'here'],
          ['哪些看板有更新？', 'seen'],
          ['有哪些代为决策？', 'auto'],
        ]
      : askIdeas(c);
  setHTML(
    C.children[0],
    CH.jump && list.some((m) => m.id === CH.jump.k)
      ? `<button class="jump" data-chjump="${CH.jump.k}">${av(CH.jump.a, true)}${esc(nameOf(CH.jump.a))}已回复${icon('down')}</button>`
      : show && !CH.run
        ? ideas.map(([t, i]) => `<button data-chq="${esc(t)}">${icon(i)}${esc(t)}</button>`).join('')
        : '',
  );
  setHTML(
    $('.ch-x', C),
    wall
      ? `<span class="ch-w">${icon('wall')}全部看板</span>`
      : ctx.length
        ? ctx.map((id) => chChip(id, true)).join('')
        : `<span class="ch-w">${icon(bIcon(board))}当前看板</span>`,
  );
  const to = CH.to && board.agentIds.includes(CH.to) ? CH.to : null;
  setHTML(
    $('.ch-f', C),
    (wall
      ? ''
      : `<button class="ch-to" data-chto="1" title="回答方" data-why="默认由白板回答；白板未记录的内容，可转交给对应的 agent">${to ? av(to, true) + esc(nameOf(to)) : icon('wall') + '由白板回答'}${icon('down')}</button>`) +
      `<span class="sp"></span>` +
      (ui.model
        ? `<button class="ch-mo${ui.realModel ? ' on' : ''}" data-chreal="1" title="${ui.realModel ? '使用模拟回答' : '使用真实模型'}" data-why="${ui.realModel ? '当前使用本机 magpie 中的模型' : '使用本机 magpie 中的模型回答，将消耗少量额度'}">${icon('Sparkles')}${ui.realModel ? '真实模型' : '模拟'}</button>`
        : app.live
          ? ''
          : `<span class="ch-mo" title="模拟回答" data-why="答案根据白板内容推导得出。在已发布的页面中可使用真实模型">模拟</span>`) +
      (CH.run
        ? `<button class="btn on icon send" data-chstop="1" title="停止">${icon('Stop')}</button>`
        : `<button class="btn on icon send" data-chsend="1" title="发送 ↵">${icon('up')}</button>`),
  );
}

/* 新问的那句顶到最上面，回答从它下面往下长，读起来不用追着滚 */
export function chatDown(id) {
  const L = $('#pane-chat .ch-l'),
    el = L && [...L.children].find((e) => e.dataset.key === id);
  if (el) L.scrollTo({ top: el.offsetTop - 14, behavior: CALM ? 'auto' : 'smooth' });
}

function chatBadge() {
  const n = CH.fresh[board.id] || 0,
    el = $('#ch-n');
  if (el) setText(el, n || '');
}

export function chatClick(e) {
  const q = (s) => e.target.closest(s),
    M = (id) => chatList().find((m) => m.id === id);
  let b;
  if ((b = q('[data-chx]'))) {
    const id = b.dataset.chx;
    CH.ctx = CH.ctx.filter((x) => x !== id);
    if (board.sel === id) {
      board.sel = null;
      CH.sig = null;
      scheduleRender();
    }
    renderChat();
    return true;
  }
  if (q('[data-chsend]')) {
    ask($('#ch-q').value);
    return true;
  }
  if ((b = q('[data-chjump]'))) {
    CH.jump = null;
    chatDown(b.dataset.chjump);
    renderChat();
    return true;
  }
  if (q('[data-chstop]')) {
    if (CH.run) CH.run.ctl.abort();
    return true;
  }
  if ((b = q('[data-chq]'))) {
    ask(b.dataset.chq);
    return true;
  }
  if ((b = q('[data-chr]'))) {
    const m = M(b.dataset.m),
      r = m && m.a.rows[+b.dataset.chr];
    if (r) {
      chatDo(m, r.act);
    }
    return true;
  }
  if ((b = q('[data-cha]'))) {
    const m = M(b.dataset.m);
    if (m) chatDo(m, m.a.acts[+b.dataset.cha]);
    return true;
  }
  if ((b = q('[data-chun]'))) {
    const u = CHAT_U.get(b.dataset.chun);
    if (u && last(board.undo) === u) {
      undoBoard();
      CHAT_U.delete(b.dataset.chun);
      const m = M(b.dataset.chun);
      if (m) {
        (m.a.acts || []).concat((m.a.rows || []).map((r) => r.act).filter(Boolean)).forEach((x) => {
          x.did = 0;
        });
        m.a.back = 1;
      }
    }
    renderChat();
    return true;
  }
  if ((b = q('[data-chsee]'))) {
    const m = M(b.dataset.chsee);
    if (m) m.see = !m.see;
    renderChat();
    return true;
  }
  if ((b = q('[data-chwalk]'))) {
    const m = M(b.dataset.chwalk);
    if (m) startTour(m.a.walk, m.by);
    return true;
  }
  if ((b = q('[data-chkeep]'))) {
    const m = M(b.dataset.chkeep);
    if (m) chatKeep(m);
    return true;
  }
  if ((b = q('[data-chcopy]'))) {
    const m = M(b.dataset.chcopy);
    if (m) copyText(plainAns(m));
    return true;
  }
  if (q('[data-chclear]')) {
    const L = chatList(),
      old = L.splice(0);
    keepChat();
    renderChat();
    say('对话已清空', () => {
      L.unshift(...old);
      keepChat();
      renderChat();
    });
    return true;
  }
  if ((b = q('[data-chto]'))) {
    const r = b.getBoundingClientRect();
    chatTo(r);
    return true;
  }
  if ((b = q('[data-pickto]'))) {
    CH.to = b.dataset.pickto || null;
    $('#chto').hidden = true;
    renderChat();
    $('#ch-q').focus({ preventScroll: true });
    return true;
  }
  if (q('[data-chreal]')) {
    ui.realModel = !ui.realModel;
    put('agent-board/real', ui.realModel);
    renderChat();
    say(ui.realModel ? '已切换为真实模型，将消耗少量额度' : '已切换为模拟回答');
    return true;
  }
  if ((b = q('[data-chb]'))) {
    const [bid, id] = b.dataset.chb.split('/');
    if (app.shelf[bid])
      unshelve(bid, () => {
        if (id) focusCard(id);
      });
    else if (app.boards[bid]) switchTo(app.boards[bid], id ? { card: id } : { fit: true });
    return true;
  }
  return false;
}

function chatTo(r) {
  const el = $('#chto');
  if (!el.hidden) {
    el.hidden = true;
    return;
  }
  el.innerHTML = [['', '由白板回答', '根据白板内容即时回答，不影响正在执行的任务', '']]
    .concat(board.agentIds.map((a) => [a, nameOf(a), board.actors[a].job || '', a]))
    .map(
      ([v, t, d, a]) =>
        `<button data-pickto="${v}" class="${(CH.to || '') === v ? 'on' : ''}">${a ? av(a, true) : icon('wall')}<span><b>${esc(t)}</b><small>${esc(d)}</small></span></button>`,
    )
    .join('');
  el.hidden = false;
  el.style.left = clamp(r.left, 8, innerWidth - el.offsetWidth - 8) + 'px';
  el.style.top = Math.max(8, r.top - el.offsetHeight - 6) + 'px';
}

export function copyText(t) {
  // 隔离的网页里，剪贴板接口会被拒，退回老办法
  const ok = () => say('已复制'),
    old = () => {
      const x = document.createElement('textarea'),
        f = document.activeElement;
      x.value = t;
      x.style.cssText = 'position:fixed;opacity:0';
      document.body.append(x);
      x.select();
      let y = false;
      try {
        y = document.execCommand('copy');
      } catch (e) {
        /* 下面说 */
      }
      x.remove();
      if (f && f.focus) f.focus({ preventScroll: true });
      if (y) ok();
      else say('复制失败');
    };
  if (navigator.clipboard && isSecureContext) navigator.clipboard.writeText(t).then(ok, old);
  else old();
}

/* ---------- 全部看板一起问 ---------- */
const wallNow = () => {
  const R = allBoards().map((b) =>
      inBoard(b, () => ({
        n: inboxItems(board.state).length,
        k: graphOf(board.state).stuck.size,
        r: board.agentIds.filter((a) => agentState(board.state, a).state === 'run').length,
      })),
    ),
    s = (k) => R.reduce((n, x) => n + x[k], 0);
  return `共 ${allBoards().length} 个看板，${s('r')} 个 agent 正在执行${s('k') ? `，${s('k')} 项受阻` : ''}${s('n') ? `，${s('n')} 项待处理` : ''}。`;
};

function thinkWall(q) {
  q = plainQ(q);
  const early =
    isRecall('start', q) ||
    isRecall('look', q) ||
    isRecall('ruled', q) ||
    isRecall('owe', q) ||
    isRecall('mine', q) ||
    isRecall('mark', q) ||
    /(提醒|叫)我/.test(q) ||
    (/^我/.test(q) && parseWhen(q))
      ? wallRecall(q)
      : null;
  if (early) return early;
  const R = (k) => RX[k].test(q),
    each1 = (f) =>
      allBoards()
        .map((b) =>
          inBoard(b, () => {
            const x = f(b);
            return x && { b: b.id, ic: bIcon(b), ...x };
          }),
        )
        .filter(Boolean),
    name = (b) => `**${b.name}**`,
    hit = allBoards().find((b) => q.includes(b.name));
  if (hit)
    return {
      who: 'board',
      lead: inBoard(hit, () => bare(sayNow())),
      rows: inBoard(hit, () =>
        board.agentIds.map((a) => {
          const r = agentRow(a);
          return { b: hit.id, id: r.id, ic: 'agent', tone: r.tone, t: `${nameOf(a)}：${bare(r.t)}` };
        }),
      ),
      foot: '点击任意一行可进入该看板。',
      next: ['哪些项目有待处理事项？', '哪些任务受阻？'],
      read: [],
    };
  if (R('stuck')) {
    const rows = each1((b) => {
      const g = graphOf(board.state),
        x = g.src[0];
      return (
        x && {
          t: `${name(b)}：${g.stuck.size || g.src.length} 项受阻`,
          d: `建议先查看「${x.ids ? what(board.state.cards[x.ids[0]]) : x.lane ? nameOf(x.lane) : what(board.state.cards[x.id])}」，${SRC[x.k][1]}`,
          id: board.state.cards[x.id] ? x.id : null,
          tone: 'bad',
        }
      );
    });
    return rows.length
      ? {
          who: 'board',
          lead: `${rows.length} 个看板存在受阻任务。`,
          rows,
          acts: [{ t: '查看全部', k: 'lens', v: 'stuck', ic: '卡住' }],
          next: ['哪些项目有待处理事项？'],
          read: [],
        }
      : { who: 'board', lead: '各看板均没有受阻任务。', next: ['近期有哪些更新？'], read: [] };
  }
  if (R('todo') || /等/.test(q)) {
    const rows = each1((b) => {
      const a = inboxItems(board.state);
      return (
        a.length && {
          t: `${name(b)}：${a.length} 项待处理`,
          d: `建议先查看「${board.state.cards[a[0].id] ? what(board.state.cards[a[0].id]) : oneLine(a[0].t, 16)}」`,
          id: a[0].id,
          tone: a[0].hold ? 'bad' : '',
          n0: a.length,
        }
      );
    }).sort((x, y) => y.n0 - x.n0);
    return rows.length
      ? {
          who: 'board',
          lead: `${rows.length} 个看板有待处理事项，共 ${rows.reduce((n, r) => n + r.n0, 0)} 项。`,
          rows,
          acts: [{ t: '逐项处理', k: 'lens', v: 'todo', ic: 'inbox' }],
          next: ['哪些任务受阻？', '近期有哪些更新？'],
          read: [],
        }
      : { who: 'board', lead: '没有待处理事项。', next: ['近期有哪些更新？'], read: [] };
  }
  if (R('diff')) {
    const rows = each1((b) => {
      const d = inDay('d1', board.state),
        t = inDay('d0', board.state),
        n = (k) => d[k].length + t[k].length,
        x = [...t.res, ...t.done, ...d.res, ...d.done][0];
      return (
        x && {
          t: `${name(b)}：完成 ${n('done')} 项${n('res') ? `，提交 ${n('res')} 个结果` : ''}`,
          d: `最近一项：「${what(x)}」`,
          id: x.id,
        }
      );
    });
    return {
      who: 'board',
      lead: '昨日至今各看板的更新：',
      rows,
      next: ['哪些项目有待处理事项？', '哪些任务受阻？'],
      read: [],
    };
  }
  {
    const x = !/现在|整体|情况/.test(q) && wallRecall(q);
    if (x) return x;
  }
  if (!/现在|整体|情况|怎么样|概况|进度/.test(q))
    return {
      who: 'board',
      lead: '已检索所有看板，未找到相关内容。',
      p: ['请更换关键词，或进入对应看板后提问。'],
      next: ['我近期处理了哪些内容？', '哪些项目有待处理事项？'],
      read: [],
    };
  return {
    who: 'board',
    lead: wallNow(),
    rows: each1((b) => ({ t: name(b), d: bare(sayNow()), tone: graphOf(board.state).stuck.size ? 'bad' : '' })),
    foot: '进入具体看板后可获得更详细的回答。',
    next: ['哪些项目有待处理事项？', '哪些任务受阻？', '近期有哪些更新？'],
    read: [],
  };
}
