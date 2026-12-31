import { allBoards, app, board } from '../core/context.ts';
import type { Board } from '../core/types.ts';

/* 演示用的图、文件和真实运行记录。由 demo/ 登记进来，页面本身不依赖演示内容 */
export const samples = {
  pics: {}, // 名字 → 画图的函数
  docs: {}, // 文件名 → 内容
  runs: {}, // 看板 id → 真实运行记录
};

export const runOf = (b: Board) =>
  !app.live && b?.story?.startsWith('x_r_') ? samples.runs[b.story.slice(4)] : undefined;
export const isRan = (b: Board) => !!runOf(b);
// 只有全部为历史记录时才暂停模拟。混合面板也需要能看到较早提交的结果。
export const hasRecordedResults = () => !app.live && (app.mode === 'wall' ? allBoards().some(isRan) : isRan(board));
export const recordedView = () =>
  !app.live && !board.emptyPanel && (app.mode === 'wall' ? allBoards().every(isRan) : isRan(board));
