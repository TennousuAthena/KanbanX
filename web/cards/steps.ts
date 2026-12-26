import { board } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { fmtDur } from '../../core/time.ts';
import { esc, last, shortT } from '../../core/util.ts';
import { solid } from '../ui/icon.ts';
import { pa, partThreads, pin } from './parts.ts';

const stepIc = (s) =>
  s.s === 'done' ? icon('check') : s.s === 'run' ? icon('load', 'spin') : s.s === 'fail' ? icon('x') : '';

const stepIn = (c) => c.kind === 'activity' && c.status !== 'done'; // 执行中的卡：还没轮到的步骤也留出图标的位置，换步时宽度不变、不重新折行

const stepChip = (c, s, i) =>
  `<span class="s ${s.s}${s.u ? ' u' : ''}" ${pa('step:' + s.k, `第 ${i + 1} 步 · ${s.t}`)}>${stepIc(s) || (stepIn(c) ? icon('plan') : '')}${esc(shortT(s.t, 16))}${pin(c, 'step:' + s.k)}</span>`;

export const stepRow = (c, s, i) =>
  `<li class="${s.s}" ${pa('step:' + s.k, `第 ${i + 1} 步 · ${s.t}`)}><span class="si">${s.s === 'done' ? solid('done') : s.s === 'run' ? icon('load', 'spin') : s.s === 'fail' ? solid('failed') : icon('plan')}</span><span>${esc(s.t)}</span>${s.d ? `<time>${fmtDur(s.d)}</time>` : ''}${pin(c, 'step:' + s.k)}</li>`;

/* 步骤多的时候：做完的合成一个数，只露出正在做的前后几步；分了阶段的，一个阶段一行 */
export function stepsFlow(c) {
  const a = c.steps;
  if (!a || !a.length) return '';
  const key = 's:' + c.id,
    open = board.open[key],
    shown = (s) => partThreads(c, 'step:' + s.k).length;
  if (a.some((s) => s.g)) {
    const G = [];
    a.forEach((s, i) => {
      const g = s.g || '其他';
      if (!G.length || last(G).g !== g) G.push({ g, a: [] });
      last(G).a.push([s, i]);
    });
    return `<div class="phs detail" data-f="steps">${G.map(({ g, a }, n) => {
      const d = a.filter(([s]) => s.s === 'done').length,
        run = a.some(([s]) => s.s === 'run' || s.s === 'fail'),
        gk = `s:${c.id}:${n}`,
        on = !!board.open[gk],
        st = d === a.length ? 'done' : run ? 'run' : 'todo',
        cur = a.find(([s]) => s.s === 'run' || s.s === 'fail');
      return `<div class="ph ${st}"><button data-fold="${gk}" title="${on ? '收起' : '展开'} ${a.length} 个步骤"><span class="si">${st === 'done' ? solid('done') : st === 'run' ? icon('load', 'spin') : icon('plan')}</span><b>${esc(g)}</b>${cur && !on ? `<span class="ph-c">${esc(shortT(cur[0].t, 12))}</span>` : ''}<em>${d}/${a.length}</em>${icon(on ? 'upc' : 'down')}</button>${on ? `<ol class="sl">${a.map(([s, i]) => stepRow(c, s, i)).join('')}</ol>` : `<i class="pb"><i style="width:${((d / a.length) * 100).toFixed(0)}%"></i></i>`}</div>`;
    }).join('')}</div>`;
  }
  if (a.length <= 8)
    return `<div class="flow detail" data-f="steps">${a.map((s, i) => stepChip(c, s, i)).join('')}</div>`;
  if (open)
    return `<div class="detail" data-f="steps"><ol class="sl">${a.map((s, i) => stepRow(c, s, i)).join('')}</ol><button class="lnk fx" data-fold="${key}">${icon('upc')}收起</button></div>`;
  const k = a.findIndex((s) => s.s !== 'done'),
    at = k < 0 ? a.length : k,
    lo = Math.max(0, at - 1),
    hi = Math.min(a.length, at + 3),
    out = [];
  a.forEach((s, i) => {
    if ((i >= lo && i < hi) || shown(s)) out.push(stepChip(c, s, i));
  });
  const nd = a.slice(0, lo).filter((s) => !shown(s)).length,
    nr = a.slice(hi).filter((s) => !shown(s)).length;
  return `<div class="flow detail" data-f="steps">${nd ? `<button class="s more done" data-fold="${key}" title="展开全部 ${a.length} 个步骤">${icon('check')}已完成 ${nd} 步</button>` : ''}${out.join('')}${nr ? `<button class="s more" data-fold="${key}" title="展开全部 ${a.length} 个步骤">其余 ${nr} 步${icon('down')}</button>` : ''}</div>`;
}
