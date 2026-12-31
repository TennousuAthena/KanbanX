import { $ } from '../dom.ts';
import { ui } from '../state.ts';
import { get, put } from '../store/store.ts';

/* =========================================================
   左栏的收起与展开；顶栏的固定与自动隐藏。窄屏两者都不适用，样式里只在 761px 以上生效
   ========================================================= */
const label = (el, t: string, key: string) => {
  el.removeAttribute('title');
  el.dataset.tip = t + ' ' + key;
  el.setAttribute('aria-label', t);
};

export function setSide(open: boolean) {
  $('#app').classList.toggle('no-side', !open);
  $('#inbox').inert = !open; // 收起后 Tab 键也走不进去
  const b = $('#side-tab');
  b.setAttribute('aria-expanded', open);
  label(b, open ? '收起左栏' : '展开左栏', 'S');
  put('agent-board/side', open);
}

/* ---------- 顶栏：没固定时藏在上面，鼠标碰到窗口顶边再滑下来 ---------- */
const EDGE = 6, // 离顶边这么近就算碰到
  STAY = 280; // 鼠标离开后等一下再收，不然擦个边就没了
let IN = false, // 鼠标在顶栏上
  POP = false, // 弹层是从顶栏里点开的
  TAB = false, // 正用 Tab 键在走
  T: Timer = 0;

const floating = () => $('#app').classList.contains('float-top');
/* 从顶栏打开的东西还开着，顶栏就不能走 */
const held = () => {
  POP &&= !$('#pop').hidden;
  return (
    IN ||
    POP ||
    ui.switcher ||
    $('#panels').matches(':popover-open') ||
    (TAB && $('#topbar').contains(document.activeElement))
  );
};
function leaveTop(ms = STAY) {
  clearTimeout(T);
  T = setTimeout(() => {
    T = 0;
    if (held()) leaveTop();
    else $('#app').classList.remove('top-in');
  }, ms);
}
export function peekTop() {
  if (!floating()) return;
  $('#app').classList.add('top-in');
  leaveTop();
}

export function setTop(fixed: boolean) {
  $('#app').classList.toggle('float-top', !fixed);
  $('#app').classList.toggle('top-in', !fixed && IN);
  if (!fixed) leaveTop();
  const b = $('#top-tab');
  b.setAttribute('aria-pressed', fixed);
  label(b, fixed ? '自动隐藏顶栏' : '固定顶栏', 'H');
  put('agent-board/top', fixed);
}

export function bindBars() {
  setSide(get('agent-board/side') !== false);
  setTop(get('agent-board/top') !== false);
  $('#side-tab').onclick = toggleSide;
  $('#top-tab').onclick = toggleTop;
  const top = $('#topbar');
  top.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch' || e.buttons) return; // 拖着东西经过，不算要看顶栏
    IN = true;
    peekTop();
  });
  top.addEventListener('pointerleave', () => {
    IN = false;
  });
  top.addEventListener('click', () => {
    POP = true;
  });
  addEventListener('keydown', (e) => (TAB = e.key === 'Tab'), true);
  top.addEventListener('focusin', () => {
    if (TAB) peekTop();
  });
  addEventListener(
    'pointermove',
    (e) => {
      TAB = false;
      if (e.clientY <= EDGE && !e.buttons && e.pointerType === 'mouse') peekTop();
    },
    { capture: true, passive: true },
  );
  // 鼠标甩得快，会跳过顶边直接出了窗口
  document.documentElement.addEventListener('pointerleave', (e) => {
    if (e.clientY <= 0 && !e.buttons && e.pointerType === 'mouse') {
      peekTop();
      leaveTop(900);
    }
  });
}

export const toggleSide = () => setSide($('#app').classList.contains('no-side'));
export const toggleTop = () => setTop(floating());
