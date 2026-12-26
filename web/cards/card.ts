import { callDue, callWhen } from '../../core/calls.ts';
import { agentOff, oneLine, what } from '../../core/cards.ts';
import { app, board, live, nameOf, nowView } from '../../core/context.ts';
import { capOf, zi } from '../../core/crits.ts';
import { etaOf, etaTip, queueNo } from '../../core/eta.ts';
import { extText, graphOf, isAsk } from '../../core/graph.ts';
import { icon } from '../../core/icons.ts';
import { kindInfo } from '../../core/labels.ts';
import { agentOf, idxOf } from '../../core/lookup.ts';
import { heard, ownCall } from '../../core/recap.ts';
import { isTask } from '../../core/state.ts';
import { TERM } from '../../core/terms.ts';
import { isUnread, msgCount, openOnly, threadsOf } from '../../core/threads.ts';
import { MIN, fmtDur, fmtShort, fmtWhen, since, span } from '../../core/time.ts';
import { esc } from '../../core/util.ts';
import { barChart } from './chart.ts';
import { critHTML, dueHTML } from './crits.ts';
import { relN, waitRow } from './deps.ts';
import { farLead, fld, footHTML, impactHTML, kd, lbl, okBtn, ownBox, pa, pin } from './parts.ts';
import { stepsFlow } from './steps.ts';
import { tellHTML } from './tell.ts';
import { filesHTML, isLong, para, txt } from './old-text.ts';
import { av } from '../mates/face.ts';
import { noteHTML, stripHTML } from '../notes/note.ts';
import { solid } from '../ui/icon.ts';
import { note, word } from '../ui/notes.ts';

export function cardHTML(c) {
  if (c.kind === 'note') return noteHTML(c);
  const off = agentOff(c),
    [ik, label] = off ? ['paused', '已暂停'] : kindInfo(c),
    on = live(),
    owner = c.owner || c.by;
  const ts = openOnly(threadsOf(board.view, c.id)),
    n = msgCount(ts),
    task = isTask(c);
  const ok =
    c.kind === 'assumption' && c.status === 'confirmed'
      ? '已确认'
      : c.kind === 'result' && c.review === 'ok'
        ? '已认可'
        : '';
  const src = graphOf(board.view).by[c.id],
    lead = farLead(c),
    far = `<div class="far-title">${icon(ik)}${esc(c.short || c.title || c.text)}</div>${lead ? `<p class="far-sub">${esc(lead)}</p>` : ''}${src && src.out.length ? `<span class="far-n">阻塞 ${src.out.length}</span>` : ''}<div class="far-ic">${ik === 'plan' || ik === 'activity' ? icon(ik) : solid(ik)}</div>`;
  const bar =
    '<div class="cbar">' +
    (n || on
      ? `<button class="cb${n ? ' has' : ''}${ts.some(isUnread) ? ' new' : ''}" data-act="thread" data-whole="1" data-id="${c.id}" title="评论">${icon('comment')}${n || ''}</button>`
      : '') +
    (on ? `<button class="cb" data-act="edit" data-id="${c.id}" title="编辑">${icon('edit')}</button>` : '') +
    '</div>';
  const rev =
    c.rev > 1
      ? `<span class="rev" title="第 ${c.rev} 版">${icon('again')}${c.rev}</span>`
      : c.redo && c.kind !== 'result'
        ? `<span class="rev" title="重做">${icon('again')}</span>`
        : '';
  const hd = `<div class="card-hd">${kd(ik, label, ok)}${word(label)}${ok ? word(ok) : ''}${av(task ? agentOf(c) || owner : owner, true)}${rev}<span class="hd-r">${lkHTML(c)}<span class="when" title="${fmtWhen(c.at)}">${fmtShort(c.at)}</span></span></div>`;
  const T =
    `<div class="title" data-f="title">${esc(c.title)}</div>` +
    (c.mind
      ? `<div class="mind" data-f="mind" ${pa('mind', '注意')}>${icon('mind')}<span>${txt(c, 'mind')}</span>${on ? `<button class="mini" data-act="unmind" data-id="${c.id}" title="移除便签">${icon('x')}</button>` : ''}</div>`
      : '') +
    stripHTML(c);
  let b = '';
  switch (c.kind) {
    case 'goal':
      b = T + (c.body ? `<div class="sub" data-f="body">${txt(c, 'body')}</div>` : '') + critHTML(c);
      break;
    case 'constraint':
      b = T + fld(c, 'why', '理由') + dueHTML(c) + heardHTML(c, on);
      break;
    case 'decision': {
      const sup = c.status === 'superseded' && board.view.cards[c.supersededBy];
      b =
        T +
        fld(c, 'why', '理由') +
        (c.rejected && c.rejected.length
          ? `<div class="field detail" data-f="rejected" ${pa('rejected', '未选')}>${lbl('rejected', '未选')}<span class="v">${c.rejected.map(esc).join('、')}</span>${pin(c, 'rejected')}</div>`
          : '') +
        (sup ? `<div class="meta">${icon('取代')}${esc(what(sup))}</div>` : '') +
        (ownCall(c) && !c.okd
          ? `<div class="own1 detail">${icon('auto')}<span>由${esc(nameOf(agentOf(c) || c.by))}代为决策，待确认</span></div>${on ? `<div class="acts">${okBtn('okd', 1, c.id, 'check', '同意', 1)}${c.options ? okBtn('okd', 'swap', c.id, 'swap', '更换') : okBtn('okd', 'no', c.id, 'x', '不同意')}</div>` : ''}`
          : '') +
        heardHTML(c, on);
      break;
    }
    case 'question':
      if (c.need) {
        b =
          T +
          fld(c, 'context', '背景') +
          needHTML(c) +
          `<div class="meta"><span class="wait" title="提出至今">${icon('clock')}${since(c.at)}</span></div>`;
        break;
      }
      b =
        T +
        (c.context
          ? `<div class="field ctx detail${isLong(c.context) ? ' long' : ''}" data-f="context" ${pa('context', '背景')}>${lbl('context', '背景')}<span class="v">${txt(c, 'context')}</span>${pin(c, 'context')}</div>`
          : '') +
        (graphOf(board.view).held[c.id] ? '' : note('选择后将据此执行', 'detail')) +
        `<div class="opts">${optsShown(c)
          .map(
            ([o, i]) =>
              `<div class="optw" ${pa('opt:' + i, o.label)}><button class="opt${o.label.length + (o.detail || '').length > 17 ? ' two' : ''}" data-act="answer" data-opt="${i}" data-id="${c.id}"><span class="ol">${esc(o.label)}${o.rec ? `<em class="rec" title="推荐">${solid('star')}</em>` : ''}${o.conflict ? `<em class="conf" title="${esc(o.conflict)}">${icon('warn')}</em>` : ''}</span><span class="od detail">${esc(o.detail || '')}</span></button>${pin(c, 'opt:' + i)}</div>`,
          )
          .join(
            '',
          )}${(c.options || []).length > 6 ? `<button class="lnk fx" data-fold="o:${c.id}">${board.open['o:' + c.id] ? icon('upc') + '收起' : `其余 ${c.options.length - 5} 个选项` + icon('down')}</button>` : ''}</div>` +
        ownBox(c) +
        `<div class="meta"><span class="wait" title="提出至今">${icon('clock')}${since(c.at)}</span>${(c.stuck || []).map((a) => av(a, true)).join('')}</div>`;
      break;
    case 'assumption':
      b =
        T +
        fld(c, 'why', '理由') +
        (c.status === 'open'
          ? note('尚未确认，暂按此执行', 'detail') +
            (on
              ? `<div class="acts">${okBtn('assume', 1, c.id, 'check', '确认', 1)}${okBtn('assume', 0, c.id, 'x', '否决')}</div>`
              : '')
          : c.status === 'rejected'
            ? `<div class="resolved">${icon('ask')}如何调整？</div>`
            : '');
      break;
    case 'activity': {
      if (c.status === 'failed') {
        b = T + failHTML(c);
        break;
      }
      if (c.ext && c.status !== 'done') {
        b = T + extHTML(c);
        break;
      }
      if (c.status === 'done') {
        b =
          T +
          `<div class="donel${c.doneWarn ? ' warn' : ''}">${icon(c.doneWarn ? 'warn' : 'check')}<span>${esc(c.doneLine || '完成')}</span></div>`;
        break;
      }
      const pct = Math.round((c.progress || 0) * 100),
        wf = board.view.cards[c.waitFor],
        cur = (c.steps || []).find((s) => s.s === 'run');
      const qt = c.quietAt && c.status === 'running' && !off;
      const st = qt
        ? `无进展`
        : c.status === 'waiting'
          ? wf && wf.kind === 'question'
            ? what(wf)
            : '即将继续'
          : c.status === 'paused' || off
            ? cur
              ? '暂停于：' + cur.t
              : '已暂停'
            : c.stepNote || '开始';
      const same1 = c.status === 'running' && !off && cur && st === cur.t; // 步骤里已经写了，近景就不重复
      b =
        T +
        (qt
          ? `<div class="fail-t quiet">${icon('eta')}<span>${c.gone ? '会话已关闭' : fmtDur(nowView() - c.quietAt) + '无进展'}，当前步骤「${esc(cur ? cur.t : c.stepNote || '开始')}」</span></div>`
          : '') +
        (c.status === 'waiting' && isAsk(wf)
          ? ''
          : `<div class="statusline${same1 || qt ? ' alt' : ''}">${c.status === 'waiting' ? icon('question') : '<span class="live"></span>'}<span>${esc(st)}</span></div>`) +
        `<div class="prog"><i style="width:${pct}%"></i></div>` +
        `<div class="progtxt"><span>${pct}%</span><span class="sp" title="${esc(etaTip(c))}">${span(c.started || c.at)}${etaHTML(c)}</span>${on && !off ? (c.status === 'paused' ? `<button class="mini" data-act="resume" data-id="${c.id}" title="继续">${icon('play')}</button>` : `<button class="mini" data-act="pause" data-id="${c.id}" title="暂停">${icon('pause')}</button>`) : ''}</div>` +
        stepsFlow(c) +
        (qt && on && c.gone
          ? note('在项目文件夹中重新启动 agent 并输入“继续”，即可从此处继续', 'detail')
          : qt && on
            ? note('任务可能已阻塞，可催办或从此步骤重新执行', 'detail') +
              `<div class="acts">${okBtn('nudge', 1, c.id, 'play', '催办', 1)}${okBtn('nudge', 'again', c.id, 'again', '重新执行')}</div>`
            : '') +
        (c.metric
          ? `<div class="metric" ${pa('metric', c.metric)}>${icon('result')}<span class="mt2"${c.metric.length > 30 ? ` title="${esc(c.metric)}"` : ''}>${esc(c.metric)}</span>${pin(c, 'metric')}</div>`
          : '');
      break;
    }
    case 'plan': {
      const qn = queueNo(c);
      b =
        T +
        fld(c, 'sub', '备注') +
        stepsFlow(c) +
        (c.parked
          ? `<div class="meta"><span class="wait">${icon('park')}已搁置，暂不执行</span></div>${on ? `<div class="acts">${okBtn('unpark', 1, c.id, 'undo', '恢复')}</div>` : ''}`
          : c.ext
            ? extHTML(c)
            : graphOf(board.view).wait[c.id]
              ? ''
              : `<div class="meta"><span class="wait">${icon('clock')}${qn === 1 ? '下一项' : qn ? `第 ${qn} 项` : '排队中'}</span></div>`);
      break;
    }
    case 'result':
      b =
        T +
        (c.stale ? `<div class="strip">${icon('again')}待重做</div>` : '') +
        (c.metrics ? metricsHTML(c) : '') +
        (c.chart ? `<div class="chart detail">${barChart(c)}</div>` : '') +
        (c.look
          ? `<div class="look" data-f="look" ${pa('look', '重点')}><span class="lbl" title="重点">${solid('look')}</span><span class="v">${txt(c, 'look')}</span>${pin(c, 'look')}</div>`
          : '') +
        (c.out ? outHTML(c) : '') +
        (c.checked
          ? `<div class="ckd detail" data-f="checked" ${pa('checked', '核对')}>${icon('check2')}<span>${txt(c, 'checked')}</span>${pin(c, 'checked')}</div>`
          : '') +
        (c.doubt
          ? `<div class="ckd dbt detail" data-f="doubt" ${pa('doubt', '存疑')}>${icon('doubt')}<span>${txt(c, 'doubt')}</span>${pin(c, 'doubt')}</div>`
          : '') +
        (c.files ? `<div class="files detail">${filesHTML(c)}</div>` : '') +
        (c.review === 'pending' && on && !c.stale
          ? note('确认无误可认可，如有疑问可追问', 'detail') +
            `<div class="acts">${okBtn('review', 'ok', c.id, 'check', '认可', 1)}${okBtn('review', 'ask', c.id, 'ask', '追问')}</div>`
          : '');
      break;
  }
  return far + bar + hd + keptHTML(c) + b + impactHTML(c) + tellHTML(c) + waitRow(c) + footHTML(c);
}

const heardHTML = (c, on) =>
  heard(c)
    ? `<div class="own1 detail">${icon('ask')}<span>${esc(nameOf(c.by))}将此记录为你的决定，请核实</span></div>${on ? `<div class="acts">${okBtn('okd', 1, c.id, 'check', '属实', 1)}${okBtn('heard', 'no', c.id, 'x', '不属实')}</div>` : ''}`
    : '';

/* 你离开以后变过的：写明上次看到的是什么样。还有：到时候要叫你的 */
export const changed = (id) => !!app.back && !app.back.off && app.back.b === board.id && live() && !!app.back.by[id];

export function keptHTML(c) {
  const x = changed(c.id) && app.back.by[c.id],
    k0 = live() ? idxOf(board.view).callsByCard.get(c.id) : null,
    k = k0 && !callDue(board.view, k0) ? k0 : null;
  return (
    (x
      ? `<p class="cwas">${icon('history')}<span>${x.fresh ? '上次查看后新增' : `上次查看时：${esc(x.a)}`}</span></p>`
      : '') +
    (k
      ? `<p class="cwas">${icon(k.mine ? 'owe' : 'later')}<span>${callWhen(k)}提醒${k.text ? `：${esc(oneLine(k.text, 24))}` : ''}</span></p>`
      : '')
  );
}

/* 和几张卡有关系：指着就亮出来，点开能看清是哪种关系 */
export const lkHTML = (c) => {
  const n = relN(c);
  return n
    ? `<button class="lk" data-rel="${c.id}" title="${n} 个关联" data-why="悬停查看关联卡片，点击可添加或解除">${icon('rel')}${n}</button>`
    : '';
};

/* 要你给东西：写明要什么、放哪。这里不收密码，都是你自己弄好了，回来点一下 */
export function needHTML(c, wide) {
  const N = c.need,
    on = live(),
    left = N.items.filter((x) => !x.ok).length;
  return (
    `<ul class="nd">${N.items.map((x, i) => `<li class="${x.ok ? 'on' : ''}"><button ${on ? `data-act="got" data-v="${i}" data-id="${c.id}"` : 'disabled'} title="${x.ok ? '标记为未提供' : '标记为已提供'}">${x.ok ? solid('done') : icon('plan')}</button><span><b>${esc(x.t)}</b>${x.d ? `<small>${esc(x.d)}</small>` : ''}</span></li>`).join('')}</ul>${N.where ? `<p class="nd-w">${icon('project')}<span>${esc(N.where)}</span></p>` : ''}` +
    (on && !wide
      ? `<div class="acts">${okBtn('gave', 1, c.id, 'check', left && left < N.items.length ? '其余已提供' : '已全部提供', 1)}${okBtn('gave', 0, c.id, 'comment', '无法提供')}</div>`
      : '')
  );
}

/* 等外面：审核、供货、排队的机器。写明等谁、等了多久、大概什么时候有结果 */
function extHTML(c) {
  const x = c.ext,
    over = x.eta && x.eta < nowView();
  return (
    `<div class="exl${over ? ' over' : ''}">${icon('ext')}<span>${esc(extText(x))}</span></div>${x.note ? `<div class="field detail${isLong(x.note) ? ' long' : ''}"><span class="v">${para(x.note)}</span></div>` : ''}<div class="meta"><span class="wait" title="已等待">${icon('clock')}已等待 ${span(x.since || c.upd)}</span></div>` +
    (live()
      ? `<div class="acts">${okBtn('came', 1, c.id, 'check', '已就绪', 1)}${okBtn('came', 0, c.id, 'comment', '更换方案')}</div>`
      : '')
  );
}

/* 选项太多先露出 5 个，推荐的一定在里面 */
function optsShown(c) {
  const a = (c.options || []).map((o, i) => [o, i]);
  if (a.length <= 6 || board.open['o:' + c.id]) return a;
  const r = a.findIndex(([o]) => o.rec),
    h = a.slice(0, 5);
  if (r > 4) h[4] = a[r];
  return h;
}

/* 数字：名字停一下有解释；有对比的写涨跌 */
/* 成品就是一小段话的：原文摆出来，一点就复制 */
export const outHTML = (c, bid) => {
  const n = zi(c.out),
    k = capOf(board.view, `${c.title} ${c.short || ''}`),
    over = k ? n - k.n : 0;
  return `<div class="outt" data-f="out" ${pa('out', '原文')}><p>${esc(c.out)}</p><small${over > 0 ? ' class="ov"' : ''} title="${over > 0 ? esc('要求为「' + k.t + '」') : '含标点符号'}">${n} 字${over > 0 ? `，超出 ${over}` : ''}</small><button class="mini" data-copyout="${c.id}"${bid ? ` data-b="${bid}"` : ''} title="复制">${icon('copy')}</button></div>`;
};

export function metricsHTML(c, full) {
  const key = 'o:' + c.id,
    cut = c.metrics.length > 6 && !full,
    all = cut && !board.open[key] ? c.metrics.slice(0, 5) : c.metrics,
    m3 = c.metrics.length > 3,
    len = (s) => [...String(s || '')].reduce((n, x) => n + (x.codePointAt(0) > 255 ? 1.7 : 1), 0),
    wide1 = Math.max(...c.metrics.map((m) => len(m.v) + (m.d ? 2 + len(m.d) * 0.7 : 0))),
    cols = full
      ? ' wrap'
      : c.metrics.length > 2 && wide1 > 6
        ? wide1 > 12
          ? ' c1'
          : ' c2'
        : c.metrics.length === 2 && wide1 > 12
          ? ' c1'
          : ''; // 数字长就少摆几列，别切掉
  return (
    `<div class="metrics${m3 && !cols ? ' many' : ''}${cols}">${all.map((m, i) => `<div ${pa('metric:' + i, `${m.k} ${m.v}`)}><b>${esc(m.v)}${m.d ? `<em class="${m.bad ? 'dn' : 'up'}">${icon(/^[-−]/.test(m.d) ? 'fall' : 'rise')}${esc(m.d)}</em>` : ''}</b><span title="${esc(m.k)}" data-why="${esc(m.note || TERM[m.k] || '')}">${esc(m.k)}</span>${pin(c, 'metric:' + i)}</div>`).join('')}` +
    (cut
      ? `<button class="mt-more" data-fold="${key}">${board.open[key] ? icon('upc') + '收起' : `其余 ${c.metrics.length - 5} 项`}</button>`
      : '') +
    '</div>'
  );
}

const etaHTML = (c) => {
  const t = etaOf(c);
  return t > MIN ? `<span class="kl eta"> · 剩余约 ${fmtDur(t)}</span>` : '';
};

/* 出错：说清哪一步、什么错、试了几次，然后让你选 */
function failHTML(c) {
  const cur = (c.steps || []).find((s) => s.s === 'fail' || s.s === 'run');
  return (
    `<div class="fbox"><div class="fail-t">${solid('failed')}<span>${esc(cur ? `失败步骤「${cur.t}」` : '执行失败')}${c.tries ? `，已尝试 ${c.tries} 次` : ''}</span></div>${c.error ? `<code class="detail">${esc(c.error)}</code>` : ''}</div>${stepsFlow(c)}` +
    (live()
      ? note('无法自行恢复，请选择处理方式', 'detail') +
        `<div class="acts">${okBtn('retry', 1, c.id, 'again', '重试', 1)}${okBtn('retry', 'skip', c.id, 'next', '跳过')}${okBtn('retry', 'tell', c.id, 'comment', '补充说明')}</div><div class="qk detail"><button data-ask="通俗说明" data-id="${c.id}">${icon('plain')}通俗说明</button></div>`
      : '')
  );
}
