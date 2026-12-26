import Menu from './Menu.svelte';
import {
  cameTask,
  convertNote,
  copyCard,
  doFirst,
  giveTo,
  parkTask,
  pauseTask,
  rechoose,
  redoTask,
  removeCard,
  resumeTask,
  retryTask,
  userLink,
  userUnlink,
} from '../../core/actions.ts';
import { callDue, callsOf, callWhen, endCall } from '../../core/calls.ts';
import { what } from '../../core/cards.ts';
import { app, board, nameOf } from '../../core/context.ts';
import { rep } from '../../core/folds.ts';
import { causeOf, fruitOf, openTask, relLine } from '../../core/graph.ts';
import { icon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { agentOf } from '../../core/lookup.ts';
import { notePics } from '../../core/notes.ts';
import { isTask } from '../../core/state.ts';
import { shortT } from '../../core/util.ts';
import { CAM, fitAll, focusCard } from '../canvas/camera.ts';
import { setLines } from '../canvas/edges.ts';
import { scheduleRender } from '../canvas/flags.ts';
import { foldAll, reveal, saveSoon } from '../canvas/folds.ts';
import { openChat } from '../chat/chat.ts';
import { vpRect } from '../dom.ts';
import { openDrawer } from '../drawer/drawer.ts';
import { startEdit } from '../edit/form.ts';
import { newCard } from '../edit/new.ts';
import { openLens } from '../lens/lens.ts';
import { zoomInAt } from '../main/zoom.ts';
import { copyNote, noteTop } from '../notes/free.ts';
import { newNoteAt, pasteAt, pickMedia, tonesOf } from '../notes/place.ts';
import { openMedia } from '../notes/viewer.ts';
import { ui } from '../state.ts';
import { say } from '../ui/toast.ts';
import { avatar, type AvatarView } from '../ui/views.ts';
import { seeThen } from '../views/check.ts';
import { sendMenu } from '../wall/manage.ts';
import { callMenu } from './calls.ts';
import { openPop } from './pop.ts';
import { openRel } from './rel.ts';
import { openThread } from './thread.ts';

/* ---------- 菜单 ---------- */
/* 菜单里的一项：h 是小标题，s 是分隔线；其余是能点的，f 是点了做什么。
   a 是 agent 的头像，i 是图标，k 是快捷键，d 是灰色的补充 */
export type MenuItem = {
  h?: string;
  s?: number;
  t?: string;
  i?: string;
  c?: string;
  a?: string;
  sw?: string;
  k?: string;
  d?: string;
  danger?: unknown;
  on?: unknown;
  f?: () => unknown;
};
export type MenuView = {
  items: (Omit<MenuItem, 'f' | 'a'> & { who?: AvatarView })[];
  tones: { k: string; t: string; on: boolean }[] | null;
};
export function openMenu(anchor, items: MenuItem[], key: string, tones: MenuView['tones'] = null) {
  const m = { items: items.map(({ f, a, ...x }) => ({ ...x, ...(a ? { who: avatar(a, true) } : {}) })), tones };
  return openPop({ key: 'm:' + key, cls: 'menu', side: anchor.card ? 'side' : 'below', anchor, items, C: Menu, m });
}

export function cardMenu(id, anchor) {
  const c = board.state.cards[id],
    a = agentOf(c),
    k = c.kind,
    it = [];
  if (k === 'note')
    it.push(
      ...(notePics(c).length ? [{ i: 'fit', t: '查看大图', d: '双击图片', f: () => openMedia(id) }] : []),
      { i: 'edit', t: '编辑', k: 'E', f: () => startEdit(id) },
      { i: 'Image', t: '添加图片或文件…', f: () => pickMedia({ id }) },
      { i: 'look2', t: '颜色', f: () => openMenu(anchor, [], 'tone' + id, tonesOf(c)) },
      { i: 'copy', t: '复制一张', k: '⌘D', f: () => copyNote(id) },
      ...(c.free ? [{ i: 'first', t: '置于顶层', f: () => noteTop(id) }] : []),
      { s: 1 },
      { i: 'chat', t: '提问', k: '/', f: () => openChat({ ctx: [id] }) },
    );
  else
    it.push(
      { i: 'chat', t: '提问', k: '/', f: () => openChat({ ctx: [id] }) },
      { i: 'edit', t: '编辑', k: 'E', f: () => startEdit(id) },
    );
  it.push(
    { i: 'comment', t: '评论', k: 'C', f: () => openThread({ card: id }) },
    { i: 'rel', t: '关联', k: 'L', f: () => openRel(id) },
    { i: 'rel', t: '上下游', k: 'R', f: () => openLens('tale', { id }) },
    { s: 1 },
  );
  if (c.parked) it.push({ i: 'undo', t: '恢复', f: () => parkTask(id, false) });
  if (c.ext && openTask(c)) it.push({ i: 'check', t: '已就绪', f: () => cameTask(id) });
  if (k === 'activity' && c.status === 'failed')
    it.push(
      { i: 'again', t: '重试', f: () => retryTask(id, 1) },
      { i: 'next', t: '跳过此步骤', f: () => retryTask(id, 'skip') },
    );
  else if (k === 'activity' && !c.ext)
    it.push(
      c.status === 'done'
        ? { i: 'again', t: '重做', f: () => redoTask(id) }
        : c.status === 'paused'
          ? { i: 'play', t: '继续', k: 'P', f: () => resumeTask(id) }
          : { i: 'pause', t: '暂停', k: 'P', f: () => pauseTask(id) },
    );
  if (k === 'plan' && !c.parked) it.push({ i: 'first', t: '优先', f: () => doFirst(id) });
  if (openTask(c) && !c.parked) it.push({ i: 'park', t: '搁置', f: () => parkTask(id) });
  if (k === 'result') {
    const src = Object.values(board.state.edges).find((e) => e.to === id && e.rel === '产出');
    if (src) it.push({ i: 'again', t: '重做', f: () => redoTask(src.from) });
  }
  if (k === 'decision' && c.options) it.push({ i: 'swap', t: '更改决定', f: () => rechooseMenu(id) });
  {
    const x = callsOf(board.state).find((y) => y.card === id && !callDue(board.state, y));
    it.push(
      x
        ? {
            i: 'later',
            t: '取消提醒',
            d: callWhen(x),
            f: () => {
              endCall(x.id, 'drop');
              say('取消提醒', true);
            },
          }
        : { i: 'later', t: '设置提醒…', f: () => callMenu(id, anchor) },
    );
  }
  if (k === 'decision' || k === 'constraint')
    it.push({ i: 'history', t: '查看决策时的状态', f: () => seeThen(board, id) });
  if (isTask(c) && c.status !== 'done')
    board.agentIds
      .filter((x) => x !== a)
      .slice(0, 4)
      .forEach((x) => it.push({ a: x, t: '转交给' + nameOf(x), f: () => giveTo(id, x) }));
  if (k === 'note')
    it.push(
      { i: 'task', t: '转为任务', f: () => convertNote(id, 'plan') },
      { i: 'decision', t: '转为决策', f: () => convertNote(id, 'decision') },
      { i: 'constraint', t: '转为约束', f: () => convertNote(id, 'constraint') },
    );
  if (k !== 'question' && Object.keys(app.boards).length > 1)
    it.push({ i: 'send', t: '移动到…', f: () => sendMenu(id, anchor) });
  if (!['question', 'result', 'goal', 'note'].includes(k))
    it.push({ i: 'copy', t: '复制', k: '⌘D', f: () => copyCard(id) });
  it.push(
    {
      i: 'info',
      t: '详情',
      f: () => {
        board.sel = id;
        scheduleRender();
        openDrawer('detail');
      },
    },
    { s: 1 },
    { i: 'trash', t: '删除', k: '⌫', danger: 1, f: () => removeCard(id) },
  );
  openMenu(anchor, it, 'card' + id);
}

export function newMenu(pt) {
  const it = [
    { i: 'note', t: '新建便签', k: 'N', f: () => newNoteAt(pt) },
    { i: 'Clipboard', t: '粘贴', k: '⌘V', f: () => pasteAt(pt) },
    { i: 'Image', t: '添加图片或文件…', f: () => pickMedia({ x: pt.x, y: pt.y }) },
    { s: 1 },
  ];
  board.agentIds.forEach((a) => it.push({ a, t: '新建任务', d: nameOf(a), f: () => newCard('plan', { lane: a }) }));
  it.push(
    { i: 'decision', t: '新建决策', f: () => newCard('decision') },
    { i: 'constraint', t: '新建约束', f: () => newCard('constraint') },
  );
  const st = Object.values(board.fl.items);
  it.push(
    { s: 1 },
    ...(st.some((x) => x.k === 'stack') ? [{ i: 'fold', t: '全部展开', f: () => foldAll(true) }] : []),
    ...(st.some((x) => x.k === 'grip') ? [{ i: 'fold', t: '全部收起', f: () => foldAll(false) }] : []),
    { i: 'rel', t: ui.lines ? '隐藏连线' : '显示连线', k: 'G', f: () => setLines(!ui.lines) },
    { s: 1 },
    {
      i: 'SearchZoomIn',
      t: '放大到此处',
      d: '双击',
      f: () => {
        const r = vpRect();
        zoomInAt(r.left + pt.x * CAM.z + CAM.x, r.top + pt.y * CAM.z + CAM.y);
      },
    },
    { i: 'fit', t: '查看全貌', k: 'F', f: () => fitAll(600) },
  );
  openMenu(pt, it, 'new');
}

export function edgeMenu(id, pt) {
  const e = board.state.edges[id];
  if (!e) return;
  const a = causeOf(e),
    b = fruitOf(e),
    task = openTask(board.state.cards[b]) && openTask(board.state.cards[a]);
  openMenu(
    pt || board.edgeMid[id],
    [
      { h: relLine(board.state, e) },
      { i: kindInfo(board.state.cards[a])[0], t: what(board.state.cards[a]), f: () => focusCard(a) },
      { i: kindInfo(board.state.cards[b])[0], t: what(board.state.cards[b]), f: () => focusCard(b) },
      { s: 1 },
      { i: 'rel', t: '上下游', f: () => openLens('tale', { id: b }) },
      ...(task && e.rel !== '依赖'
        ? [
            {
              i: 'wait',
              t: '改为依赖关系',
              f: () => {
                userUnlink(id);
                userLink(b, a, '依赖');
              },
            },
          ]
        : task
          ? [
              {
                i: '依据',
                t: '改为仅供参考',
                f: () => {
                  userUnlink(id);
                  userLink(a, b, '依据');
                },
              },
            ]
          : []),
      { i: 'unlink', t: '解除关联', danger: 1, f: () => userUnlink(id) },
    ],
    'edge' + id,
  );
}

/* 收着的卡之间的连线：点开看是哪几张，点一条就去看 */
export function edgeList(ids, pt) {
  const es = ids.map((id) => board.view.edges[id]).filter(Boolean);
  if (!es.length) return;
  openMenu(
    pt,
    [
      { h: `${es.length} 个关联` },
      ...es.slice(0, 12).map((e) => {
        const hid = rep(e.from) !== e.from ? e.from : e.to,
          o = board.view.cards[hid];
        return { i: kindInfo(o)[0], t: relLine(board.view, e), f: () => focusCard(hid) };
      }),
      { s: 1 },
      {
        i: 'fold',
        t: '展开此组',
        f: () => {
          es.forEach((e) => {
            reveal(e.from);
            reveal(e.to);
          });
          saveSoon();
        },
      },
    ],
    'es' + ids[0],
  );
}

export function rechooseMenu(id) {
  const c = board.state.cards[id];
  const el = openMenu(
    { card: id },
    [
      { h: c.ask || c.title },
      ...c.options.map((o, i) => ({
        i: i === c.answer ? 'done' : 'plan',
        on: i === c.answer,
        t: o.label,
        d: shortT(o.detail, 12),
        f: () => rechoose(id, i),
      })),
    ],
    're' + id,
    `<div class="own" style="padding:4px 5px 5px;margin:2px 0 0"><label>${icon('edit')}<input data-re="${id}" placeholder="其他…" autocomplete="off"></label></div>`,
  );
  if (el) el.style.setProperty('--q', 'var(--dec)');
}
