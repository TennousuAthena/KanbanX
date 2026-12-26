/* =========================================================
   核心需要页面做的事都走这里。核心不认识页面：服务端运行时这些都是空的，页面启动时换成真的
   ========================================================= */
export const page = {
  wake() {}, // 有事发生，主循环醒一醒
  scheduleRender() {},
  saveSoon() {},
  dressBoard(b) {}, // 新看板：建好画布上的几层元素
  say(text, undo?) {},
  sayStale() {}, // 又做了别的事，上一条提示里的“撤销”过时了
  undoUI() {},
  commitEdit() {},
  leaveForm() {},
  closePop() {},
  inView(id) {
    return true;
  },
  focusCard(id, flash?, side?) {},
  flashCard(id) {},
  showBoth(a, b) {},
  openThread(o) {},
  openChat(o) {},
};
