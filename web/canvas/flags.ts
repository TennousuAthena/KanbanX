import { board, LISTENERS, live } from '../../core/context.ts';
import { wake } from '../main/loop.ts';

export const scheduleRender = () => {
  board.needSync = true;
  wake();
};

export function watchRender() {
  LISTENERS.push(() => {
    if (live()) scheduleRender();
  });
}
