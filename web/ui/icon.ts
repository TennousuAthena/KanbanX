import { IC, icon } from '../../core/icons.ts';

const FILLED = {}; // 有没有填充样式，查过一次就记住

export const solid = (k, cls) => {
  const n = IC[k] || k;
  return icon((FILLED[n] ??= !!document.getElementById(`r-${n}-f`)) ? n + '-f' : n, cls);
};
