import {
  gaveNeed,
  nudgeTask,
  pauseTask,
  resolveImpact,
  retryTask,
  userAnswer,
  userAssume,
  userReview,
  userSuggest,
} from '../../core/actions.ts';
import { askIdeas } from '../../core/answers/board.ts';
import { callName, endCall, whenPicks } from '../../core/calls.ts';
import { oneLine, what } from '../../core/cards.ts';
import { CK_ZH, checkItems, ckUse } from '../../core/check.ts';
import { app, board, inBoard, nameOf, projOf } from '../../core/context.ts';
import { downstream, whyAsk } from '../../core/graph.ts';
import { bIcon, icon } from '../../core/icons.ts';
import { inboxItems } from '../../core/inbox.ts';
import { FIELD_ZH, kindInfo } from '../../core/labels.ts';
import { act, emit, setRead, snapshot } from '../../core/log.ts';
import { agentOf } from '../../core/lookup.ts';
import { md, mdi } from '../../core/md.ts';
import { looked } from '../../core/recap.ts';
import { agoZh, fmtDur, fmtThen, span } from '../../core/time.ts';
import { did, undoOn } from '../../core/undo.ts';
import { esc, shortT, uid } from '../../core/util.ts';
import { kindVar } from '../canvas/minimap.ts';
import { metricsHTML, needHTML, outHTML } from '../cards/card.ts';
import { barChart } from '../cards/chart.ts';
import { diffHTML } from '../cards/parts.ts';
import { filesHTML } from '../cards/old-text.ts';
import { $$ } from '../dom.ts';
import { msgHTML } from '../drawer/detail.ts';
import { CALM } from '../env.ts';
import { each, renderLens, scope } from './lens.ts';
import { av } from '../mates/face.ts';
import { REL_H, relDesc, relGroups } from '../popover/rel.ts';
import { ui } from '../state.ts';
import { solid } from '../ui/icon.ts';
import { note } from '../ui/notes.ts';
import { setHTML } from '../ui/patch.ts';
import { say } from '../ui/toast.ts';
import { checkDo, checkEnd, checkGo, checkHTML } from '../views/check.ts';
import { elsewhere } from '../wall/paint.ts';

/* ---------- 待处理：一次只看一件，处理完自动到下一件 ---------- */
export const todoKey = (b, it) => `${b.id}/${it.cid || it.tid || it.id}/${it.k}`;

export function todoList() {
  const late = ui.lens.late,
    rows = each((b) =>
      (ui.lens.tab === 'check' ? checkItems(ui.lens.all || app.mode === 'wall') : inboxItems(board.state)).map(
        (it) => ({
          ...it,
          b,
          key: todoKey(b, it),
        }),
      ),
    )
      .flat()
      .sort((x, y) => x.pr - y.pr || x.at - y.at);
  // 到点的先说；其余同一块看板的挨着，急的那块在前。一块过完再换下一块，不用来回想
  if (scope().length > 1) {
    const best = {};
    rows.forEach((x, i) => {
      if (x.k !== 'call' && !(x.b.id in best)) best[x.b.id] = i;
    });
    rows.sort(
      (x, y) =>
        (y.k === 'call') - (x.k === 'call') || (best[x.b.id] ?? 0) - (best[y.b.id] ?? 0) || x.pr - y.pr || x.at - y.at,
    );
  }
  return [
    ...rows.filter((x) => !late.includes(x.key)),
    ...rows.filter((x) => late.includes(x.key)).sort((x, y) => late.indexOf(x.key) - late.indexOf(y.key)),
  ];
}

const TODO_ZH = {
  ...CK_ZH,
  call: '已到期',
  question: '待决策',
  need: '待提供',
  failed: '出错',
  stuck: '无进展',
  impact: '是否重做',
  suggest: '建议',
  assumption: '假设',
  reply: '回复',
  result: '新结果',
};

export const big = (n, act, v, i, t, d = '', cls = '') =>
  `<button class="bo ${cls}" data-do="${act}" data-v="${v}"><kbd>${n}</kbd>${i ? icon(i) : ''}<span><b>${t}</b>${d ? `<small>${d}</small>` : ''}</span></button>`;

export const sayBox = (act, ph, chips = []) =>
  `<div class="td-say">${chips.length ? `<div class="chips">${chips.map((x) => `<button data-do="${act}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}<label>${icon('edit')}<input data-say="${act}" placeholder="${ph}" autocomplete="off"></label></div>`;

function focusHTML(it) {
  const c = board.state.cards[it.id],
    t = it.tid && board.state.threads[it.tid],
    who = (it.who || [])[0] || (c && agentOf(c)),
    T = c ? c.title || oneLine(c.text, 40) : '';
  const hd = `<div class="td-hd"><span class="kd">${icon(it.ic)}</span><b>${TODO_ZH[it.k] || it.label}</b>${who ? `${av(who, true)}<span>${esc(nameOf(who))}</span>` : ''}<span class="sp"></span><span>${icon(bIcon(it.b))}${esc(it.b.name)}</span>${it.k === 'gone' ? '' : `<span>${icon('clock')}<span>${ui.lens.tab === 'check' ? agoZh(it.at) : it.k === 'call' ? '已到期' : `${span(it.at)}前提出`}</span></span>`}</div>`;
  let b = '';
  const G0 =
      (ui.lens.all || app.mode === 'wall') &&
      it.k !== 'gone' &&
      Object.values(board.state.cards).find((x) => x.kind === 'goal'),
    sw =
      G0 && G0.id !== it.id
        ? `<p class="td-bd">${icon(bIcon(it.b))}<span>${esc(projOf(it.b) ? projOf(it.b).name : '')} / ${esc(it.b.name)}</span><b>${esc(G0.title)}</b></p>`
        : '';
  if (ui.lens.tab === 'check') b = checkHTML(it);
  if (it.k === 'call') {
    const x = board.state.calls[it.cid];
    b = `<h1>${esc(callName(board.state, x))}</h1><p class="td-why">${icon(x.mine ? 'owe' : 'later')}${x.mine ? '个人提醒' : '定时提醒'}，${agoZh(x.made)}创建${x.on === 'done' ? '。该任务已完成' : x.on === 'change' ? '。该卡片有更新' : ''}</p>${c ? `<button class="td-card" data-b="${it.b.id}" data-go="${c.id}" title="在白板中查看"><span style="color:var(${kindVar(c)})">${icon(kindInfo(c)[0])}</span><span><b>${esc(c.title || oneLine(c.text, 40))}</b><small>${looked(c)}</small></span>${icon('go')}</button>` : ''}<div class="bos">${big(1, 'called', 'done', 'check', x.whole ? '恢复查看' : '已完成', x.whole ? '先展示更新概览' : '')}${big(2, 'called', 'later', 'later', '明天提醒', fmtThen(whenPicks().find((p) => p[0] === '明天早上')[1]))}${big(3, 'called', 'drop', 'x', '不再提醒', '取消此提醒')}</div>`;
  }
  if (it.k === 'need')
    b = `<h1>${esc(T)}</h1>${c.context ? `<div class="md">${md(c.context)}</div>` : ''}<p class="td-why">${icon('info')}${esc(whyAsk(c))}</p>${needHTML(c, true).replace(/data-act="got"/g, `data-b="${it.b.id}" data-act="got"`)}<div class="bos">${big(1, 'gave', 1, 'check', '已全部提供', '将据此继续执行')}</div>${sayBox('cant', '无法提供？请说明原因')}`;
  if (it.k === 'question')
    b = `<h1>${esc(T)}</h1>${c.context ? `<div class="md">${md(c.context)}</div>` : ''}<p class="td-why">${icon('info')}${esc(whyAsk(c))}</p><div class="bos">${c.options.map((o, i) => big(i + 1, 'answer', i, '', `${esc(o.label)}${o.rec ? `<em>${solid('star')}推荐</em>` : ''}`, `${esc(o.detail || '')}${o.conflict ? `<i>${icon('warn')}${esc(o.conflict)}</i>` : ''}`, o.rec ? 'rec' : '')).join('')}</div>${sayBox('answer', '以上均不合适？可自行填写')}`;
  if (it.k === 'failed')
    b = `<h1>${esc(T)}</h1><p class="td-why">${icon('failed')}${esc((c.steps || []).find((s) => s.s === 'fail' || s.s === 'run') ? `失败步骤「${(c.steps || []).find((s) => s.s === 'fail' || s.s === 'run').t}」` : '执行失败')}${c.tries ? `，已尝试 ${c.tries} 次` : ''}</p>${c.error ? `<pre class="mc"><code>${esc(c.error)}</code></pre>` : ''}<div class="bos">${big(1, 'retry', 1, 'again', '重试', '适用于临时性问题')}${big(2, 'retry', 'skip', 'next', '跳过此步骤', '适用于后续不依赖此步骤')}</div>${sayBox('tell', '说明调整方式')}`;
  if (it.k === 'stuck') {
    const cur = (c.steps || []).find((s) => s.s === 'run');
    b = `<h1>${esc(T)}</h1><p class="td-why">${icon('eta')}当前步骤「${esc(cur ? cur.t : '开始')}」，已 ${fmtDur(Date.now() - c.quietAt)}无进展，可能已阻塞</p>${c.tool ? `<pre class="mc"><code>${esc(c.tool)}</code></pre>` : ''}<div class="bos">${big(1, 'nudge', 1, 'play', '催办', '要求说明情况并继续')}${big(2, 'nudge', 'again', 'again', '从此步骤重新执行', '保留已完成的步骤')}${big(3, 'stop', 1, 'pause', '暂停任务', '稍后再处理')}</div>${sayBox('tell', '说明调整方式')}`;
  }
  if (it.k === 'impact')
    b = `<h1>「${esc(T)}」已修改，后续内容是否重做？</h1><p class="td-why">${icon('info')}以下 ${c.impact.ids.length} 项基于修改前的内容</p><ul class="td-rel">${c.impact.ids
      .map((id) => board.state.cards[id])
      .filter(Boolean)
      .map(
        (x) =>
          `<li>${icon(kindInfo(x)[0])}<b>${esc(x.title)}</b><span>${esc(oneLine(x.look || x.doneLine || '', 24))}</span></li>`,
      )
      .join(
        '',
      )}</ul><div class="bos">${big(1, 'impact', 'redo', 'again', '全部重做', '按新的前提重新执行')}${big(2, 'impact', 'skip', 'x', '无需重做', '保留现有结果')}</div>`;
  if (it.k === 'suggest') {
    const g = c.suggest;
    b = `<h1>建议修改「${esc(what(c))}」的${FIELD_ZH[g.field]}</h1><p class="td-diff">${diffHTML(c[g.field], g.value)}</p><p class="td-why">${icon('info')}${esc(g.why || '')}</p><div class="bos">${big(1, 'sg', 1, 'check', '采纳', '按建议内容修改')}${big(2, 'sg', 0, 'x', '不采纳', '保留原有内容')}</div>`;
  }
  if (it.k === 'assumption') {
    const no = c.status === 'rejected',
      dn = downstream(board.state, c.id).map((x) => board.state.cards[x]);
    b = `<h1>${esc(T)}</h1>${c.why ? `<div class="md">${md(c.why)}</div>` : ''}<p class="td-why">${icon('info')}${no ? '已否决，请说明调整方式' : `尚未确认，暂按此执行${dn.length ? `。影响「${esc(what(dn[0]))}」${dn.length > 1 ? `等 ${dn.length} 项` : ''}` : ''}`}</p>${no ? sayBox('fix', '请说明调整方式', ['按晚划分', '再按年龄分层']) : `<div class="bos">${big(1, 'assume', 1, 'check', '确认', '后续均按此执行')}</div>${sayBox('deny', '不成立？请说明调整方式')}`}`;
  }
  if (it.k === 'result')
    b = `<h1>${esc(T)}</h1>${c.look ? `<p class="td-look">${mdi(c.look)}</p>` : ''}${c.out ? outHTML(c, it.b.id) : ''}${c.checked ? `<p class="td-why ckd">${icon('check2')}${mdi(c.checked)}</p>` : ''}${c.doubt ? `<p class="td-why ckd dbt">${icon('doubt')}${mdi(c.doubt)}</p>` : ''}${c.metrics ? metricsHTML(c, true).replace(/<button class="pin.*?<\/button>/g, '') : ''}${c.chart ? `<div class="chart">${barChart(c)}</div>` : ''}${c.files ? `<div class="files">${filesHTML(c, it.b.id)}</div>` : ''}<div class="bos">${big(1, 'review', 'ok', 'check', '认可', '结果确认无误')}</div>${sayBox('ask', '如有疑问，可直接提问', (board.qa[c.id] || []).map((x) => x[0]).slice(0, 2))}`;
  if (it.k === 'reply')
    b = `<h1>${esc(c ? T : board.state.meta[t.lane].title)}</h1><div class="td-th">${t.msgs.slice(-4).map(msgHTML).join('')}</div><div class="bos">${big(1, 'solve', 1, 'done', '已知悉', '关闭此评论')}</div>${sayBox('reply', '继续回复')}`;
  const G = c ? relGroups(board.state, c.id) : null,
    rel = G
      ? ['hold', 'wait', 'up', 'down']
          .flatMap((k) => G[k].map((r) => ({ k, r, o: board.state.cards[r.id] })))
          .slice(0, 6)
      : [];
  if (c && it.k !== 'gap')
    b += `<div class="td-ask"><span>${icon('chat')}需要更多信息？</span>${askIdeas(c)
      .slice(0, 3)
      .map(([t]) => `<button data-ask="${esc(t)}" data-b="${it.b.id}" data-id="${c.id}">${esc(t)}</button>`)
      .join('')}<button data-ask="" data-b="${it.b.id}" data-id="${c.id}">其他问题</button></div>`;
  return (
    `${hd}${sw}<div class="td-b">${b}</div>` +
    (rel.length
      ? `<div class="td-ctx"><h4>相关</h4>${rel.map(({ k, r, o }) => `<button data-b="${it.b.id}" data-go="${o.id}" title="在白板中查看"><span style="color:var(${kindVar(o)})">${icon(kindInfo(o)[0])}</span><span><b>${esc(o.title || oneLine(o.text, 30))}</b><small>${esc((k === 'wait' || k === 'hold' ? REL_H[k] + '，' : '') + relDesc(board.state, k, r))}</small></span></button>`).join('')}</div>`
      : '')
  );
}

export function lensTodo(host) {
  const a = todoList();
  let i = a.findIndex((x) => x.key === ui.lens.cur);
  const was = ui.lens.i ?? 0;
  if (i < 0) {
    i = Math.min(was, a.length - 1);
    if (i >= 0 && ui.lens.late.includes(a[i].key) && a.some((x) => !ui.lens.late.includes(x.key))) i = 0;
  }
  ui.lens.i = Math.max(0, i);
  ui.lens.cur = i >= 0 ? a[i].key : null;
  if (!host._td) {
    host.innerHTML = '<div class="td-dots ls-x"></div><div class="td-w"></div><div class="td-ft ls-x"></div>';
    host._td = 1;
  }
  const [dots, w, ft] = host.children,
    cur = a[i],
    old = $$('.td', w).find((x) => !x.inert); // 正在退场的不算
  setHTML(
    dots,
    a.length
      ? `<span>第 ${i + 1} 项，共 ${a.length} 项</span>${a.map((x, n) => `<button data-to="${esc(x.key)}" class="k-${x.k}${n === i ? ' on' : ''}" title="${TODO_ZH[x.k] || x.label} · ${esc(shortT(x.t, 18))}">${icon(x.ic)}</button>`).join('')}`
      : '',
  );
  setHTML(
    ft,
    a.length
      ? `<button class="btn" data-mv="-1" ${i ? '' : 'disabled'} title="上一项 ←">${icon('left')}上一项</button><button class="btn" data-late="1" title="移至最后 S" ${a.length > 1 ? '' : 'disabled'}>${icon('later')}稍后处理</button><button class="btn" data-b="${cur.b.id}" data-go="${cur.id || ''}" data-lane="${cur.lane || ''}">${icon('open')}在白板中查看</button><button class="btn" data-mv="1" ${i < a.length - 1 ? '' : 'disabled'} title="下一项 →">下一项${icon('right')}</button>${note(ui.lens.tab === 'check' ? '数字键选择，S 移至最后，⌘Z 撤回上一项' : '数字键选择，回车采用推荐方案，S 移至最后')}`
      : '',
  );
  if (!cur) {
    const more = ui.lens.all || app.mode === 'wall' || ui.lens.tab === 'check' ? 0 : elsewhere();
    if (!old || old.dataset.key !== 'end') {
      if (old) old.remove();
      const el = document.createElement('div');
      el.className = 'td end';
      el.dataset.key = 'end';
      el.innerHTML =
        ui.lens.tab === 'check'
          ? checkEnd()
          : `<div class="td-mates">${scope()
              .flatMap((b) =>
                inBoard(b, () => board.agentIds.map((x) => `<span>${av(x, false, '', 'excited')}</span>`)),
              )
              .slice(0, 7)
              .join(
                '',
              )}</div><h1>已全部处理</h1><p>${ui.lens.n ? `本次共处理 ${ui.lens.n} 项。` : ''}新的事项将显示在此处及左侧栏。</p>${more ? `<button class="btn on" data-scope="1">${icon('wall')}其他看板有 ${more} 项待处理</button> ` : ''}<button class="btn${more ? '' : ' on'}" data-lens="board">返回白板</button>`;
      w.append(el);
      if (!CALM && ui.lens.n)
        el.animate(
          [
            { opacity: 0, transform: 'translateY(14px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 360, easing: 'cubic-bezier(.2,.9,.3,1.1)' },
        );
    }
    return;
  }
  const html = inBoard(cur.b, () => focusHTML(cur));
  if (old && old.dataset.key === cur.key) {
    const f = document.activeElement;
    if (!(old.contains(f) && f.tagName === 'INPUT')) setHTML(old, html);
    return;
  }
  const el = document.createElement('div');
  el.className = 'td tk-' + cur.k;
  el.dataset.key = cur.key;
  el.dataset.src = cur.b.id + '/' + cur.id;
  setHTML(el, html);
  const dir = ui.lens.dir || 1;
  ui.lens.dir = 0;
  if (old && !CALM) {
    // 处理完的往上收走，翻看的左右滑开
    const r = old.getBoundingClientRect(),
      q = w.getBoundingClientRect();
    Object.assign(old.style, {
      position: 'absolute',
      left: r.left - q.left + 'px',
      top: r.top - q.top + 'px',
      width: r.width + 'px',
      pointerEvents: 'none',
    });
    old.removeAttribute('data-src');
    old.inert = true;
    old.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: ui.lens.did ? 'translateY(-60px) scale(.94)' : `translateX(${-dir * 90}px)` },
      ],
      { duration: 240, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' },
    ).onfinish = () => old.remove();
    el.animate(
      [
        { opacity: 0, transform: ui.lens.did ? 'translateY(26px)' : `translateX(${dir * 90}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 320, delay: 60, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' },
    );
  } else if (old) old.remove();
  ui.lens.did = false;
  w.append(el);
  w.scrollTop = 0;
  app.wallDirty = true;
  app.wallAt = 0; // 左栏也跟着标出现在是哪件
}

/* 在这里做的每件事都能撤，撤了它会回到眼前 */
export function todoDo(k, v) {
  const cur = ui.lens && ui.lens.k === 'todo' && todoList().find((x) => x.key === ui.lens.cur);
  if (!cur) return;
  const { b, id, tid } = cur,
    key = cur.key;
  let msg = '';
  if (ui.lens.tab === 'check') {
    if (['edit', 'swap', 'go'].includes(v) && k === 'ck') return checkGo(cur, v);
    msg = inBoard(b, () => checkDo(cur, k, v));
    if (!msg) return;
    const q = (n) =>
      inBoard(b, () => {
        if (['old', 'spot'].includes(cur.k)) ckUse(cur.k, n);
      });
    q(1);
    ui.lens.n++;
    ui.lens.did = true;
    ui.lens.cur = null;
    ui.lens.back = key;
    app.wallDirty = true;
    renderLens();
    say(
      msg,
      v === 'down'
        ? false
        : () => {
            undoOn(b);
            q(-1);
            ui.lens && ((ui.lens.cur = key), (ui.lens.n = Math.max(0, ui.lens.n - 1)), renderLens());
          },
    );
    return;
  }
  const post = (text, o) =>
    emit({
      type: 'comment',
      by: 'user',
      tid: (o && o.tid) || uid('t'),
      text,
      ...(o && o.tid
        ? {}
        : { card: id, part: null, label: null, to: agentOf(board.state.cards[id]) || board.agentIds[0] }),
    });
  inBoard(b, () => {
    const c = board.state.cards[id];
    if (id && !c && k !== 'called') return;
    if (k === 'answer') {
      const i = /^\d+$/.test(v) && c.options[+v] ? +v : -1;
      userAnswer(id, i, String(v));
      msg = '已决定：' + shortT(i < 0 ? v : c.options ? c.options[i].label : v, 16);
    }
    if (k === 'called') {
      const x = board.state.calls[cur.cid],
        at = v === 'later' ? whenPicks().find((p) => p[0] === '明天早上')[1] : 0;
      endCall(cur.cid, v === 'later' ? 'wait' : v, at);
      msg = v === 'later' ? '将于明天提醒' : v === 'drop' ? '已取消提醒' : x.whole ? '已恢复' : '已完成';
    }
    if (k === 'gave') {
      gaveNeed(id);
      msg = '已提供';
    }
    if (k === 'cant') {
      post(v);
      msg = '已告知';
    }
    if (k === 'assume') {
      userAssume(id, true);
      msg = '已确认';
    }
    if (k === 'deny') {
      const s0 = snapshot(id);
      act('reject', id, { status: 'rejected' });
      post(v);
      did(
        '否决',
        () => emit({ type: 'restore', by: 'user', ...s0 }),
        () => act('reject', id, { status: 'rejected' }),
      );
      msg = '已告知';
    }
    if (k === 'fix' || k === 'ask' || k === 'tell') {
      if (k === 'tell') {
        if (c.quietAt) nudgeTask(id, 1);
        else retryTask(id, 1);
      }
      post(v);
      msg = k === 'ask' ? '已提问，收到回复后将再次显示' : '已告知';
    }
    if (k === 'review') {
      userReview(id, 'ok');
      msg = '已认可';
    }
    if (k === 'sg') {
      userSuggest(id, v === '1');
      msg = v === '1' ? '已采纳' : '未采纳';
    }
    if (k === 'impact') {
      resolveImpact(id, v);
      msg = v === 'redo' ? '已安排重做' : '已标记为无需重做';
    }
    if (k === 'nudge') {
      nudgeTask(id, v);
      msg = v === 'again' ? '已从此步骤重新执行' : '已催办';
    }
    if (k === 'stop') {
      pauseTask(id);
      msg = '已暂停';
    }
    if (k === 'retry') {
      retryTask(id, v);
      msg = v === 'skip' ? '已跳过' : '已安排重试';
    }
    if (k === 'reply') {
      post(v, { tid });
      setRead(tid, board.state.threads[tid].msgs.length);
      msg = '已回复';
    }
    if (k === 'solve') {
      setRead(tid, board.state.threads[tid].msgs.length);
      const go = (x) => emit({ type: 'thread', by: 'user', tid, patch: { status: x } });
      go('resolved');
      did(
        '解决',
        () => go('open'),
        () => go('resolved'),
      );
      msg = '已关闭';
    }
  });
  ui.lens.n++;
  ui.lens.did = true;
  ui.lens.cur = null;
  ui.lens.late = ui.lens.late.filter((x) => x !== key);
  ui.lens.back = key;
  app.wallDirty = true;
  renderLens();
  say(
    msg,
    ['reply', 'ask', 'fix', 'tell', 'cant'].includes(k)
      ? false
      : () => {
          undoOn(b);
          ui.lens && ((ui.lens.cur = key), (ui.lens.n = Math.max(0, ui.lens.n - 1)), renderLens());
        },
  );
}

export function todoMove(d) {
  const a = todoList(),
    i = a.findIndex((x) => x.key === ui.lens.cur) + d;
  if (!a[i]) return;
  ui.lens.dir = d;
  ui.lens.cur = a[i].key;
  renderLens();
}

export function todoLater() {
  const a = todoList(),
    i = a.findIndex((x) => x.key === ui.lens.cur);
  if (a.length < 2) return;
  const key = ui.lens.cur;
  ui.lens.cur = (a[i + 1] || a[0]).key;
  ui.lens.late = [...ui.lens.late.filter((x) => x !== key), key];
  ui.lens.dir = 1;
  renderLens();
  say('已移至最后');
}
