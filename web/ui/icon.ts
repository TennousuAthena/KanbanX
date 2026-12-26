import { IC, icon } from '../../core/icons.ts';

/* 图标表里的名字。卡片类型、动作都有自己的代号，没登记的就是图标本名 */
export const iconName = (k: string) => IC[k] || k;

const FILLED: Record<string, boolean> = {}; // 有没有填充样式，查过一次就记住

export function solidName(k: string) {
  const n = iconName(k);
  return (FILLED[n] ??= !!document.getElementById(`r-${n}-f`)) ? n + '-f' : n;
}

/* 还没换成组件的地方先用着 */
export const solid = (k: string, cls?: string) => icon(solidName(k), cls);
