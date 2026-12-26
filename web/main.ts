/* 页面从这里开始：接好核心要用的界面动作，登记演示内容，绑事件，启动 */
import './env.ts';
import './styles/index.css';
import { watchWall } from '../core/context.ts';
import { page } from '../core/page.ts';
import { addDemo } from '../demo/index.ts';
import { undoUI } from './actions/undo.ts';
import { focusCard, inView, showBoth } from './canvas/camera.ts';
import { flashCard } from './canvas/cards.ts';
import { scheduleRender, watchRender } from './canvas/flags.ts';
import { saveSoon } from './canvas/folds.ts';
import { openChat } from './chat/chat.ts';
import { commitEdit } from './edit/form.ts';
import { watchLive, watchLiveReplies } from './live/live.ts';
import { launch, watchSaves } from './main/boot.ts';
import { wake } from './main/loop.ts';
import { watchMates } from './mates/mates.ts';
import { bindNoteClicks, bindNoteClipboard, bindNoteDrop } from './notes/drop.ts';
import { bindNoteTyping } from './notes/edit.ts';
import { bindNoteImages } from './notes/store.ts';
import { bindViewer } from './notes/viewer.ts';
import { closePop, leaveForm } from './popover/pop.ts';
import { openThread } from './popover/thread.ts';
import { say, sayStale, watchToasts } from './ui/toast.ts';
import { dressBoard } from './wall/make.ts';

Object.assign(page, {
  wake,
  scheduleRender,
  saveSoon,
  dressBoard,
  say,
  sayStale,
  undoUI,
  commitEdit,
  leaveForm,
  closePop,
  inView,
  focusCard,
  flashCard,
  showBoth,
  openThread,
  openChat,
});

/* 每条事件谁先知道：形象先反应，再排重画，然后提示、全部看板、送给服务、存盘 */
watchMates();
watchRender();
watchToasts();
watchWall();
watchLive();
watchLiveReplies();
watchSaves();

bindNoteTyping();
bindNoteImages();
bindNoteDrop();
bindNoteClipboard();
bindNoteClicks();
bindViewer();

addDemo();
launch();
