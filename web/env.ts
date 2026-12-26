import { app } from '../core/context.ts';

/* 由看板服务打开时，地址里带着钥匙；直接打开文件就是演示 */
app.live = window.BOARD_LIVE || null;

export const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches; // 系统设了“减少动态效果”就直接切过去
