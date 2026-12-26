import { raiseImpact, redoTask, userEdit } from '../../core/actions.ts';
import { gist, lap } from '../../core/answers/text.ts';
import { putDown, whenPicks } from '../../core/calls.ts';
import { oneLine, what } from '../../core/cards.ts';
import { app, board, later, live, nameOf } from '../../core/context.ts';
import { critsOf } from '../../core/crits.ts';
import { usesOf } from '../../core/graph.ts';
import { icon } from '../../core/icons.ts';
import { act, emit, snapshot } from '../../core/log.ts';
import { agentOf, stanceOf } from '../../core/lookup.ts';
import { md, mdi } from '../../core/md.ts';
import { relOf, zhPad } from '../../core/recap.ts';
import { STANCE, setStance } from '../../core/stance.ts';
import { isTask } from '../../core/state.ts';
import { polOf } from '../../core/tells.ts';
import { agoZh, fmtDur, fmtThen, mmdd } from '../../core/time.ts';
import { did } from '../../core/undo.ts';
import { esc, shortT, uid } from '../../core/util.ts';
import { focusCard } from '../canvas/camera.ts';
import { enterHistory } from '../canvas/timeline.ts';
import { startEdit } from '../edit/form.ts';
import { closeLens } from '../lens/lens.ts';
import { big, sayBox } from '../lens/todo.ts';
import { av } from '../mates/face.ts';
import { rechooseMenu } from '../popover/menu.ts';
import { ui } from '../state.ts';
import { solid } from '../ui/icon.ts';
import { say } from '../ui/toast.ts';
import { shelve } from '../wall/manage.ts';
import { switchTo } from '../wall/switch.ts';

export const nearAim = (t) => {
  const g = gist(t),
    a = board.agentIds
      .map((x) => [
        lap(
          g,
          `${nameOf(x)} ${board.actors[x].job || ''} ${Object.values(board.state.cards)
            .filter((c) => agentOf(c) === x)
            .map((c) => c.title)
            .join(' ')}`,
        ),
        x,
      ])
      .sort((x, y) => y[0] - x[0]);
  return a[0] && a[0][0] ? a[0][1] : board.agentIds[0];
}; // 这条标准交给谁最合适

export function checkHTML(it) {
  const c = board.state.cards[it.id],
    who = c && (agentOf(c) || c.by),
    n = c ? usesOf(it.id) : 0,
    line = (i, t) => `<p class="td-why">${icon(i)}${t}</p>`,
    why = c && c.why ? `<div class="md">${md(c.why)}</div>` : '',
    then = c ? `<button class="lnk td-then" data-then="${it.id}">${icon('history')}查看决策时的状态</button>` : '';
  if (it.k === 'gone') {
    const r = relOf(it.b),
      nm = r.m && board.state.cards[r.m.id] ? what(board.state.cards[r.m.id]) : '';
    return `<h1>「${esc(it.b.name)}」${r.n ? `有 ${r.n} 处更新` : '暂无更新'}</h1>${line('history', `上次查看：${fmtDur(r.gone)}前`)}${nm ? line('here', `上次位置：「${esc(nm)}」`) : ''}<div class="bos">${big(1, 'ck', 'go', 'open', '查看更新', '先展示更新概览')}${big(2, 'ck', 'free', 'free', '改为自主推进', '仅在必要时通知')}${big(3, 'ck', 'down', 'park', '暂时搁置', `${fmtThen(whenPicks().find((x) => x[0] === '下周一')[1])} 提醒`)}</div>`;
  }
  if (it.k === 'fin') {
    const d = Object.values(board.state.cards).filter(isTask).length,
      r = Object.values(board.state.cards).filter((x) => x.kind === 'result').length;
    return `<h1>「${esc(it.b.name)}」已全部完成</h1>${line('done', `已完成 ${d} 项任务${r ? `，提交 ${r} 个结果` : ''}，最近 ${fmtDur(Date.now() - it.at)}无新增内容`)}<div class="bos">${big(1, 'ck', 'shelf', 'fold', '归档', '不再显示，仍可搜索和恢复')}${big(2, 'ck', 'ok', 'later', '暂不归档', '一周后再次提示')}</div>`;
  }
  if (it.k === 'gap') {
    const a = nearAim(it.crit);
    return `<h1>标准「${esc(it.crit)}」尚未安排</h1>${line('aim', '目标包含此标准，但目前没有对应的任务')}<div class="bos">${big(1, 'ck', 'give', 'plus', `分配给${esc(nameOf(a))}`, '由其先提出实施计划')}${big(2, 'ck', 'skip', 'later', '暂不处理', '待前期任务完成后再安排')}${big(3, 'ck', 'nocrit', 'x', '移除此标准', '从目标中删除')}</div>${sayBox('ckgive', `填写任务内容，分配给${esc(nameOf(a))}`)}`;
  }
  const alts = it.k === 'ruled' ? (c.rejected || []).slice(0, 2) : [];
  if (it.k === 'ruled')
    return `<h1>${esc(c.title)}</h1>${why}${line('auto', `由${zhPad(esc(nameOf(who)))}于${zhPad(agoZh(c.decidedAt || c.at))}代为决策，待确认${n ? `。${n} 项任务据此执行` : ''}`)}${c.rejected && c.rejected.length ? line('rejected', `未采用：${c.rejected.map((x) => esc(oneLine(x, 20))).join('、')}`) : ''}${then}<div class="bos">${big(1, 'ck', 'ok', 'check', '同意', '后续均按此执行')}${alts.map((x, i) => big(i + 2, 'ck', 'alt:' + i, 'swap', `改为「${esc(oneLine(x, 18))}」`, n ? `${n} 项任务将据此调整` : '后续将据此执行')).join('')}${big(alts.length + 2, 'ck', 'ask', 'question', '本次同意，今后事先确认', stanceOf(board.state) === 'free' ? '关注级别调整为常规关注' : '方案调整前先行确认')}</div>${sayBox('ckdeny', '不同意？请说明调整方式')}`;
  if (it.k === 'old')
    return `<h1>${esc(c.title)}</h1>${why}${line('history', `${mmdd(it.at)} ${c.kind === 'constraint' ? '设定的约束' : '作出的决策'}（${agoZh(it.at)}）。${n ? `目前 ${n} 项任务据此执行` : '目前没有任务据此执行'}`)}${then}<div class="bos">${big(1, 'ck', 'ok', 'check', '仍然有效', '继续按此执行')}${big(2, 'ck', 'edit', 'edit', '需要修改', '前往白板修改')}${big(3, 'ck', 'drop', 'trash', '撤销', n ? `${n} 项任务将受影响` : '删除此项')}</div>`;
  if (it.k === 'parked')
    return `<h1>${esc(c.title)}</h1>${c.sub ? `<div class="md">${md(c.sub)}</div>` : ''}${line('park', `已搁置 ${fmtDur(Date.now() - it.at)}`)}<div class="bos">${big(1, 'ck', 'back', 'undo', '恢复', `重新加入${esc(nameOf(who))}的任务队列`)}${big(2, 'ck', 'ok', 'later', '继续搁置', '一周后再次提示')}${big(3, 'ck', 'drop', 'trash', '取消任务', '删除此卡片')}</div>`;
  const st = c.steps || [];
  return `<h1>${esc(c.title)}</h1>${line('spot', `由${zhPad(esc(nameOf(who)))}于${zhPad(agoZh(c.finished || c.upd))}完成，可抽查执行过程`)}<p class="td-look">${mdi(c.doneLine || '完成')}</p>${
    st.length
      ? `<ul class="td-st">${st
          .slice(0, 6)
          .map((s) => `<li>${solid('done')}${esc(s.t)}</li>`)
          .join('')}${st.length > 6 ? `<li>…共 ${st.length} 步</li>` : ''}</ul>`
      : ''
  }${c.started && c.finished ? line('used', `用时 ${fmtDur(c.finished - c.started)}`) : ''}<div class="bos">${big(1, 'ck', 'ok', 'check', '确认无误', '')}${big(2, 'ck', 'redo', 'again', '要求重做', '从第一步重新执行')}</div>${sayBox('ckask', '如有疑问，可直接提问')}`;
}

/* 做了什么，回一句话；返回 false 表示去了别处，这件还留着 */
export function checkDo(it, k, v) {
  const id = it.id,
    c = board.state.cards[id],
    okd = () => {
      const was = c.okd || null,
        go = (x) => emit({ type: 'okd', by: 'user', id, v: x }),
        t = Date.now();
      go(t);
      return [() => go(was), () => go(t)];
    },
    post = (text) =>
      emit({
        type: 'comment',
        by: 'user',
        tid: uid('t'),
        text,
        card: id,
        part: null,
        label: null,
        to: agentOf(c) || (board.agentIds.includes(c.by) ? c.by : board.agentIds[0]),
      }),
    both = (label, a, b) =>
      did(
        label,
        () => {
          b[0]();
          a[0]();
        },
        () => {
          a[1]();
          b[1]();
        },
      );
  if (k === 'ckgive' || v === 'give') {
    const a = nearAim(it.crit),
      t = k === 'ckgive' ? v : '达成：' + it.crit,
      nid = uid('u'),
      go = () =>
        emit({
          type: 'place',
          by: 'user',
          card: {
            id: nid,
            kind: 'plan',
            lane: a,
            agent: a,
            status: 'todo',
            title: shortT(t, 40),
            short: shortT(t.replace(/^达成：/, ''), 12),
            aim: it.crit,
            origin: '复核',
            edited: { at: Date.now(), fields: ['new'] },
          },
        });
    go();
    did('分配任务', () => emit({ type: 'remove', by: 'user', id: nid }), go);
    return '已分配给' + nameOf(a) + '';
  }
  if (k === 'ckdeny') {
    const a = okd();
    post(v);
    did('说明调整方式', a[0], a[1]);
    return '已告知';
  }
  if (k === 'ckask') {
    const a = okd();
    post(v);
    did('提问', a[0], a[1]);
    return '已提问，收到回复后将显示在待处理中';
  }
  if (v === 'shelf') {
    const b = it.b;
    setTimeout(() => shelve(b, true), 60);
    return `「${b.name}」已归档`;
  }
  if (v === 'ok') {
    const a = okd();
    did('复核', a[0], a[1]);
    return { fin: '暂不归档', ruled: '已同意', old: '已确认仍然有效', parked: '继续搁置', spot: '已确认' }[it.k];
  }
  if (v === 'ask') {
    const a = okd(),
      free = stanceOf(board.state) === 'free',
      was = free ? board.state.stance && board.state.stance.v : polOf('way'),
      go = (x) => emit(free ? { type: 'stance', by: 'user', v: x } : { type: 'policy', by: 'user', k: 'way', v: x });
    go(free ? 'reg' : 'ask');
    both('今后事先确认', a, [() => go(was), () => go(free ? 'reg' : 'ask')]);
    return '今后将事先确认';
  }
  if (/^alt:/.test(v)) {
    const to = c.rejected[+v.slice(4)],
      s0 = snapshot(id),
      o = (c.options || []).find((x) => x.label === to),
      go = () => {
        emit({
          type: 'edit',
          by: 'user',
          id,
          patch: {
            title: o ? o.decision || o.label : to,
            short: shortT((o && o.short) || to, 12),
            why: o ? o.why || o.detail || '由你修改' : '由你修改',
            rejected: [c.short || c.title, ...c.rejected.filter((x) => x !== to)],
            ...(o ? { answer: c.options.indexOf(o) } : {}),
          },
          before: { title: c.title },
        });
        emit({ type: 'update', by: 'user', id, patch: { owner: 'user', decidedAt: Date.now() } });
        raiseImpact(id);
      };
    go();
    did('改为' + shortT(to, 8), () => emit({ type: 'restore', by: 'user', ...s0 }), go);
    return `已改为「${shortT(to, 10)}」`;
  }
  if (v === 'skip') {
    const go = (x) => emit({ type: 'crit', by: 'user', k: it.crit, v: x });
    go('skip');
    did(
      '暂不处理',
      () => go(null),
      () => go('skip'),
    );
    return '已标记为暂不处理';
  }
  if (v === 'nocrit') {
    const left = critsOf(c)
      .filter((x) => x !== it.crit)
      .join('；');
    userEdit(id, { crit: left }, '调整标准');
    return '已从目标中删除';
  }
  if (v === 'back') {
    const s0 = snapshot(id),
      go = () => act('unpark', id, { parked: null });
    go();
    did('恢复', () => emit({ type: 'restore', by: 'user', ...s0 }), go);
    return '已重新加入任务队列';
  }
  if (v === 'drop') {
    const s0 = snapshot(id),
      go = () => emit({ type: 'remove', by: 'user', id });
    go();
    did('删除', () => emit({ type: 'restore', by: 'user', ...s0 }), go);
    return '撤销';
  }
  if (v === 'redo') {
    redoTask(id);
    return '已安排重做';
  }
  if (v === 'free') {
    setStance('free');
    return '已调整为自主推进';
  }
  if (v === 'down') {
    putDown(it.b, whenPicks().find((x) => x[0] === '下周一')[1]);
    return '已搁置';
  }
  return false;
}

/* 要去白板上弄的几种：改、换一个、去看看 */
export function checkGo(it, v) {
  const { b, id } = it;
  closeLens(true);
  if (v === 'go') {
    switchTo(b);
    return;
  }
  switchTo(b, {
    card: id,
    done: () => {
      emit({ type: 'okd', by: 'user', id });
      if (v === 'edit') startEdit(id);
      else rechooseMenu(id);
    },
  });
}

/* 看看当时：回到定下来的那一刻，白板是什么样 */
export function seeThen(b, id) {
  if (ui.lens) closeLens(true);
  const go = () => {
    const c = board.state.cards[id];
    if (!c) return;
    const t = c.decidedAt || c.at;
    let k = board.log.findIndex(
      (e) =>
        (e.id === id || (e.card && e.card.id === id)) &&
        e.t >= t - 1000 &&
        (e.type === 'place' || e.op === 'answer' || (e.patch && e.patch.kind === 'decision')),
    );
    if (k < 0) k = board.log.findIndex((e) => e.t >= t);
    if (k < 0 || k >= board.log.length - 1) {
      say('该决策为最新记录');
      focusCard(id);
      return;
    }
    enterHistory(k);
    later(() => {
      if (!live()) {
        focusCard(id);
      }
    }, 120);
  };
  if (b !== board || app.mode !== 'board') switchTo(b, { fit: true, done: go });
  else go();
}

/* 看你最近怎么定的，建议松一点还是紧一点 */
function stanceHint() {
  const a = board.log.filter((e) => e.type === 'update' && e.op === 'answer' && e.by === 'user').slice(-6),
    rec = a.filter((e) => {
      const c = board.state.cards[e.id];
      return c && c.options && c.options[e.patch.answer] && c.options[e.patch.answer].rec;
    }).length,
    no =
      board.log.filter((e) => e.by === 'user' && e.type === 'update' && e.patch.owner === 'user' && !e.op).length +
      Object.values(board.state.cards).filter((c) => c.kind === 'assumption' && c.status === 'rejected').length,
    v = stanceOf(board.state);
  if (no >= 2 && v !== 'close') return ['close', `近期调整了 ${no} 项决策，可考虑提高关注级别`];
  if (a.length >= 3 && rec === a.length && v !== 'free' && !no)
    return ['free', `最近 ${a.length} 次均采用推荐方案，可考虑改为自主推进`];
  return null;
}

/* 盘完了：顺手定一下以后管多细 */
export const checkEnd = () => {
  const h = stanceHint();
  return `<div class="td-mates">${board.agentIds
    .map((x) => `<span>${av(x, false, '', 'excited')}</span>`)
    .slice(0, 7)
    .join(
      '',
    )}</div><h1>${ui.lens.n ? '复核完成' : '没有需要复核的事项'}</h1><p>${ui.lens.n ? `本次复核 ${ui.lens.n} 项。` : '决策均已确认，标准均已安排。'}请选择此看板后续的关注级别。</p><div class="ck-s">${Object.entries(
    STANCE,
  )
    .map(
      ([k, [t, ic, d]]) =>
        `<button class="${stanceOf(board.state) === k ? 'on' : ''}" data-stance="${k}">${icon(ic)}<b>${t}</b><small>${d}</small></button>`,
    )
    .join(
      '',
    )}</div>${h ? `<p class="ck-h">${icon('auto')}${h[1]}</p>` : ''}<button class="btn on" data-lens="board">返回白板</button>`;
};
