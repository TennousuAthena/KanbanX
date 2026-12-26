import { app, board, live } from '../../core/context.ts';
import { icon } from '../../core/icons.ts';
import { emit } from '../../core/log.ts';
import { did } from '../../core/undo.ts';
import { shortT } from '../../core/util.ts';
import { $ } from '../dom.ts';
import { isGhost, lvStart } from '../live/live.ts';
import { renderAll } from '../main/loop.ts';
import { av } from '../mates/face.ts';
import { ui } from '../state.ts';
import { note } from '../ui/notes.ts';
import { say } from '../ui/toast.ts';

/* 空看板：说一句话就能开始 */
const IDEAS = ['开发家庭记账小程序', '撰写睡眠分期综述', '准备周五的工作汇报'];

export function renderStart() {
  const el = $('#start'),
    on =
      app.mode === 'board' &&
      app.started &&
      live() &&
      !ui.lens &&
      !board.edit &&
      !board.fresh &&
      !Object.keys(board.state.cards).length;
  if (el.hidden !== on) return;
  el.hidden = !on;
  if (!on) return;
  if (app.live && isGhost(board)) {
    el.innerHTML = lvStart();
    return;
  }
  el.innerHTML = `<div class="st-m">${board.agentIds
    .slice(0, 3)
    .map((a) => av(a, false, '', 'attentive'))
    .join(
      '',
    )}</div><h2>请输入项目目标</h2>${note('用一句话描述即可。agent 将先拆解为若干步骤，供你确认和调整')}<label>${icon('goal')}<input id="st-q" placeholder="例如：在两周内完成睡眠分期综述的初稿" autocomplete="off" maxlength="80"><button class="btn on icon" data-start="1" title="开始 ↵">${icon('up')}</button></label><div class="chips">${IDEAS.map((x) => `<button data-idea="1">${x}</button>`).join('')}</div>`;
  if (innerWidth > 760) $('#st-q').focus({ preventScroll: true });
}

export function startWith(t) {
  t = String(t || '').trim();
  if (!t || Object.keys(board.state.cards).length) return;
  if (document.activeElement) document.activeElement.blur();
  const go = () =>
    emit({
      type: 'place',
      by: 'user',
      card: {
        id: 'g1',
        kind: 'goal',
        lane: 'anchor',
        title: t,
        short: shortT(t, 10),
        edited: { at: Date.now(), fields: ['new'] },
      },
    });
  go();
  did('设定目标', () => emit({ type: 'remove', by: 'user', id: 'g1', forget: true }), go);
  renderAll();
  say('已提交，agent 正在分析');
}
