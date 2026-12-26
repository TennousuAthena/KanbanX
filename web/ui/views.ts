/* 各处都用的小零件要显示什么 */
import { board, nameOf, nowView } from '../../core/context.ts';
import { fmtDur, fmtSpan } from '../../core/time.ts';
import { faceId } from '../mates/face.ts';

export type AvatarView = { c: string; t: string; face?: string; ic?: string; sm?: boolean; cls?: string };
export function avatar(id: string, sm = false, cls = '', mood?: string): AvatarView {
  const a = board.actors[id] || board.actors.board;
  return { c: a.c, t: nameOf(id), sm, cls, ...(a.shape ? { face: faceId(a.shape, mood) } : { ic: a.icon }) };
}

export type AgoView = { at: number; t: string; sp?: boolean };
export const ago = (at: number): AgoView => ({ at, t: fmtDur(nowView() - at) });
/* 说“用了多久”时，不写“刚刚” */
export const spent = (at: number): AgoView => ({ at, t: fmtSpan(nowView() - at), sp: true });

/* 卡片上的按钮：做什么、带什么值、图标、名字、是不是首选 */
export type ActView = { a: string; v: string | number; ic: string; t: string; on?: boolean };
export const act = (a: string, v: string | number, ic: string, t: string, on = false): ActView => ({ a, v, ic, t, on });

/* 图标、文字、带标签的文字，按次序排成一小段，给 Inline.svelte 用 */
export type Bit =
  | string
  | { ic: string; solid?: boolean; cls?: string }
  | { tag: 'b' | 'span' | 'kbd' | 'i' | 'em' | 'small'; t: string; cls?: string }
  | { undo: true }; // undo 是“撤销”按钮
export const ic = (k: string, solid = false, cls?: string): Bit => ({ ic: k, solid, cls });
export const tag = (tag: 'b' | 'span' | 'kbd' | 'i' | 'em' | 'small', t: string | number = '', cls?: string): Bit => ({
  tag,
  t: String(t),
  cls,
});
