import { $ } from '../dom.ts';
import { CALM } from '../env.ts';

/* 过渡只覆盖画布和侧栏。工具栏与浮动按钮留在原位。 */
let active: ViewTransition | undefined;
export function transitionPanel(direction: number, create: boolean, apply: () => void) {
  active?.skipTransition();
  if (CALM || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();
  const root = document.documentElement;
  const offset = (direction < 0 ? -1 : 1) * Math.min(56, Math.round(innerWidth * 0.08));
  if (!document.startViewTransition) {
    apply();
    $('#viewport').animate(
      [
        { opacity: 0, transform: create ? 'scale(.96)' : 'translateX(' + offset + 'px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 280, easing: 'cubic-bezier(.2,0,0,1)' },
    );
    return;
  }
  root.dataset.panelTransition = create ? 'create' : 'switch';
  root.style.setProperty('--panel-shift', offset + 'px');
  root.style.setProperty('--side-shift', offset / 4 + 'px');
  const transition = (active = document.startViewTransition(apply));
  transition.finished.finally(() => {
    if (active !== transition) return;
    active = undefined;
    delete root.dataset.panelTransition;
    root.style.removeProperty('--panel-shift');
    root.style.removeProperty('--side-shift');
  });
}
