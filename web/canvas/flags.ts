import { LISTENERS, board, live } from '../../core/context.ts';
import { wake } from '../main/loop.ts';
import { ui } from '../state.ts';

export const scheduleRender = () => {
  board.needSync = true;
  wake();
};

export function watchRender() {
  LISTENERS.push(() => {
    if (live()) scheduleRender();
  });
}
