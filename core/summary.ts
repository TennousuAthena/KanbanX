import { agentState } from './agents.ts';
import { callName, callsOf, callWhen } from './calls.ts';
import { mdLink, oneLine, what } from './cards.ts';
import { board, LANE_VER, live, nameOf, nowView } from './context.ts';
import { critsOf, critState } from './crits.ts';
import { editFields, LIST_GET, listDiff, verb } from './describe.ts';
import { extText, graphOf, relLine, SRC } from './graph.ts';
import { FIELD_ZH, kindInfo, ST } from './labels.ts';
import { agentOf, stanceOf } from './lookup.ts';
import { mdPlain } from './md.ts';
import { mediaTail } from './notes.ts';
import { STANCE } from './stance.ts';
import { POL, polOf, TELL } from './tells.ts';
import { threadsOf } from './threads.ts';
import { DAY, fmtClock, fmtWhen } from './time.ts';
import type { State } from './types.ts';
import { last, shortT } from './util.ts';

const SUM_CACHE = new WeakMap();

export function agentSummary(s: State) {
  const rev = s._rev || 0,
    upto = live() ? board.log.length - 1 : board.histAt,
    min = Math.floor(nowView() / 60e3),
    hit = SUM_CACHE.get(s);
  if (hit && hit.rev === rev && hit.lv === LANE_VER && hit.upto === upto && hit.min === min) return hit.text;
  const C = Object.values(s.cards),
    L = [],
    H = (t) => L.push('', '## ' + t, ''),
    tail = (t) => (t ? '：' + oneLine(t) : ''),
    nm = (id) => (s.cards[id] ? mdLink(s.cards[id], shortT(s.names[id], 18)) : shortT(s.names[id] || '已删除', 18));
  const goal = C.find((c) => c.kind === 'goal'),
    by = (k) => C.filter((c) => c.kind === k),
    cell = (t) => String(t || '').replace(/\|/g, '/');
  L.push('# ' + (goal ? goal.title : '尚未设定目标'), '');
  if (goal && (goal.body || goal.crit))
    L.push(
      ...[goal.body && '> ' + oneLine(goal.body, 300), goal.crit && '> **标准**：' + oneLine(goal.crit, 300)].filter(
        Boolean,
      ),
      '',
    );
  L.push(`更新于 ${fmtWhen(nowView())}`);
  // 你动过的地方放最前面，agent 先看这个
  const mine = [];
  for (let i = upto; i >= 0 && mine.length < 8; i--) {
    const e = board.log[i];
    if (
      e.by !== 'user' ||
      !['edit', 'relane', 'remove', 'lane', 'suggestion', 'update'].includes(e.type) ||
      (e.type === 'update' && !['pause', 'resume', 'redo', 'reject'].includes(e.op)) ||
      (e.type === 'edit' && !editFields(e).length)
    )
      continue;
    if (nowView() - e.t > 6 * 3600e3) break;
    const f =
      e.type === 'edit'
        ? editFields(e)
            .map((k) =>
              LIST_GET[k]
                ? `${FIELD_ZH[k]} ${listDiff(e.before && e.before[k], e.patch[k], LIST_GET[k])}`
                : `${FIELD_ZH[k]} ${oneLine((e.before && e.before[k]) || '无内容', 20)} → ${oneLine(e.patch[k], 30)}`,
            )
            .join('；')
        : '';
    mine.push(
      `- ${fmtClock(e.t)} **${verb(e)}** ${e.type === 'lane' ? (s.meta[e.lane] ? s.meta[e.lane].title : '') : nm(e.id)}${f ? '，' + f : ''}`,
    );
  }
  if (mine.length) {
    H('用户近期修改');
    L.push(...mine);
  }
  const ts = Object.values(s.threads).filter(
    (t) => t.status === 'open' && !t.gone && !t.cardGone && last(t.msgs).at > nowView() - 3 * DAY,
  );
  if (ts.length) {
    H('未解决的评论');
    ts.slice(-10).forEach((t) =>
      L.push(
        `- ${t.card ? nm(t.card) : s.meta[t.lane] ? s.meta[t.lane].title : ''}${t.label ? '（' + t.label + '）' : ''}：${oneLine((t.msgs.filter((m) => m.by === 'user').pop() || t.msgs[0]).text, 60)}${last(t.msgs).by === 'user' && t.to ? `，**待${nameOf(t.to)}回复**` : ''}`,
      ),
    );
  }
  const rules = s.lanes.anchor.map((id) => s.cards[id]).filter((c) => c && c.kind === 'constraint'); // 按你排的先后
  if (rules.length) {
    H('约束');
    rules.forEach((c) => L.push(`- ${mdLink(c)}${tail(c.why)}`));
  }
  if (s.stance) {
    H('关注级别');
    L.push(
      `- **${STANCE[stanceOf(s)][0]}**：${STANCE[stanceOf(s)][2]}`,
      ...STANCE[stanceOf(s)][3].slice(0, 2).map((x) => '- ' + x),
    );
  }
  {
    const g = Object.values(s.cards).find((c) => c.kind === 'goal'),
      X = critsOf(g)
        .map((t) => [t, critState(s, t)])
        .filter((x) => x[1]);
    if (X.length) {
      H('目标标准');
      X.forEach(([t, x]) => L.push(`- ${t}：${x.t}`));
    }
  }
  {
    const X = callsOf(s).filter((x) => x.mine);
    if (X.length) {
      H('用户的提醒事项');
      X.forEach((x) => L.push(`- ${callWhen(x)}：${callName(s, x)}`));
    }
  }
  const ds = by('decision').sort((a, b) => (b.decidedAt || b.at) - (a.decidedAt || a.at)),
    on = ds.filter((c) => c.status !== 'superseded'),
    off = ds.filter((c) => c.status === 'superseded');
  if (ds.length) {
    H('决策');
    on.slice(0, 12).forEach((c) =>
      L.push(
        `- ${mdLink(c)}${tail(c.why)}${c.rejected && c.rejected.length ? `。未采用：${c.rejected.map((x) => oneLine(x, 16)).join('、')}` : ''}`,
      ),
    );
    if (on.length > 12) L.push(`- 另有 ${on.length - 12} 条较早的记录，可按需查询`);
    off
      .slice(0, 6)
      .forEach((c) =>
        L.push(
          `- ~~${mdLink(c)}~~ 已作废${s.cards[c.supersededBy] ? '，已改为 ' + mdLink(s.cards[c.supersededBy]) : ''}`,
        ),
      );
  }
  const qs = by('question').filter((c) => c.status === 'open');
  if (qs.length) {
    H('待用户决策');
    L.push('> 请勿代替用户决定。', '');
    qs.forEach((c) => {
      L.push(`- **${mdLink(c)}**`);
      c.options.forEach((o, i) =>
        L.push(`  ${i + 1}. ${oneLine(o.label, 40)}${o.rec ? '（推荐）' : ''}${tail(o.detail)}`),
      );
    });
  }
  const as = by('assumption'),
    wait = as.filter((c) => c.status !== 'confirmed'),
    ok = as.filter((c) => c.status === 'confirmed');
  if (as.length) {
    H('假设');
    [...wait, ...ok.slice(-6)].forEach((c) =>
      L.push(
        `- [${c.status === 'confirmed' ? 'x' : ' '}] ${mdLink(c)}${tail(c.why)}${c.status === 'open' ? '，**尚未确认**' : c.status === 'rejected' ? '，**已否决，需调整**' : ''}`,
      ),
    );
  }
  const g = graphOf(s);
  if (g.src.some((x) => x.out.length)) {
    H('阻塞');
    g.src
      .filter((x) => x.out.length)
      .forEach((x) =>
        L.push(
          `- ${x.ids ? x.ids.map((id) => mdLink(s.cards[id])).join(' 和 ') : x.lane ? nameOf(x.lane) : mdLink(s.cards[x.id])}：**${SRC[x.k][1]}**${x.k === 'ext' ? '，' + extText(s.cards[x.id].ext) : ''}，影响 ${x.out.length} 项（${x.out
            .slice(0, 4)
            .map((o) => mdLink(s.cards[o.id], what(s.cards[o.id])))
            .join('、')}${x.out.length > 4 ? ' 等' : ''}）`,
        ),
      );
  }
  const bad = C.filter((c) => c.status === 'failed');
  if (bad.length) {
    H('出错');
    bad.forEach((c) => L.push(`- ${mdLink(c)}${tail(c.error)}${c.tries ? `，已尝试 ${c.tries} 次` : ''}`));
  }
  H('任务分工');
  L.push('| Agent | 状态 | 当前任务 | 后续任务 |', '|---|---|---|---|');
  board.agentIds.forEach((a) => {
    const st = agentState(s, a),
      c = s.cards[st.card],
      q = s.lanes[a].map((id) => s.cards[id]).filter((x) => x && x.kind === 'plan' && x.id !== st.card),
      pct = c && c.kind === 'activity' && c.status !== 'done' ? ` ${Math.round((c.progress || 0) * 100)}%` : '';
    L.push(
      `| ${cell(nameOf(a))} | ${ST[st.state][1]}${pct} | ${c && st.state !== 'idle' ? cell(mdLink(c, what(c))) + (st.state === 'run' && c.stepNote ? ' · ' + cell(c.stepNote) : '') : ''} | ${q
        .slice(0, 2)
        .map((x) => cell(mdLink(x, what(x))))
        .join('、')}${q.length > 2 ? ` 等 ${q.length} 项` : ''} |`,
    );
  });
  const rs = by('result').sort((a, b) => b.at - a.at);
  if (rs.length) {
    H('结果');
    rs.slice(0, 6).forEach((c) =>
      L.push(`- ${mdLink(c)}${tail(c.look)}${c.stale ? '，**待重做**' : c.review === 'pending' ? '，待查看' : ''}`),
    );
    if (rs.length > 6) L.push(`- 另有 ${rs.length - 6} 个较早的结果`);
  }
  const aside = C.filter((c) => c.parked);
  if (aside.length) {
    H('已搁置');
    L.push('> 用户要求暂不执行，请勿处理。', '');
    aside.forEach((c) => L.push(`- ${mdLink(c)}`));
  }
  H('通知规则');
  POL.forEach(([v, t]) => {
    const a = Object.keys(TELL).filter((k) => polOf(k, s) === v);
    if (a.length) L.push(`- **${t}**：${a.map((k) => TELL[k][0]).join('、')}`);
  });
  const ns = C.filter((c) => c.kind === 'note' && (c.text || (c.media || []).length));
  if (ns.length) {
    H('便签');
    ns.slice(-8).forEach((c) => L.push(`- ${oneLine(c.text, 200) || '无文字'}${mediaTail(c)}`));
  }
  const ms = C.filter((c) => c.kind !== 'note' && (c.media || []).length);
  if (ms.length) {
    H('附件');
    ms.slice(-8).forEach((c) => L.push(`- ${mdLink(c)}${mediaTail(c)}`));
  }
  const text = L.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
  SUM_CACHE.set(s, { rev, lv: LANE_VER, upto, min, text });
  return text;
}

export function cardDump(id) {
  const c = board.state.cards[id];
  if (!c) return `不存在编号为 ${id} 的卡片`;
  const o = {
    编号: id,
    类型: kindInfo(c)[1],
    标题: c.title,
    内容: c.text,
    说明: c.body,
    标准: c.crit,
    理由: c.why,
    背景: c.context,
    备注: c.sub,
    提醒: c.mind,
    要点: c.look,
    成品原文: c.out,
    核对方式: c.checked,
    存疑之处: c.doubt,
    已达成的标准: c.meets,
    结果: c.doneLine,
    未采用的方案: c.rejected,
    错误: c.error,
    已尝试次数: c.tries,
    负责: agentOf(c) && nameOf(agentOf(c)),
    进度: c.kind === 'activity' && c.status !== 'done' ? Math.round((c.progress || 0) * 100) + '%' : undefined,
    步骤: (c.steps || []).map(
      (s) => s.t + (s.s === 'done' ? '（已完成）' : s.s === 'run' ? '（进行中）' : s.s === 'fail' ? '（失败）' : ''),
    ),
    选项: (c.options || []).map(
      (x, i) =>
        `${i}. ${x.label}${x.rec ? '（推荐）' : ''}：${x.detail || ''}${x.conflict ? '，' + x.conflict : ''}${c.plain && (c.plain.o || [])[i] ? '。通俗说明：' + c.plain.o[i] : ''}`,
    ),
    需提供: c.need && c.need.items.map((x) => x.t + (x.ok ? '（已提供）' : '')),
    数字: (c.metrics || []).map((m) => `${m.k} ${m.v}${m.note ? '（' + m.note + '）' : ''}`),
    等待外部: c.ext && extText(c.ext),
    通俗说明: c.plain && c.plain.t,
    创建时间: fmtWhen(c.at),
    关联: Object.values(board.state.edges)
      .filter((e) => e.from === id || e.to === id)
      .map((e) => relLine(board.state, e) + ` (#${e.from === id ? e.to : e.from})`),
    评论: threadsOf(board.state, id)
      .flatMap((t) => t.msgs.map((x) => `${nameOf(x.by)}：${oneLine(x.text, 160)}`))
      .slice(-6),
    知会记录: Object.values(board.state.tells)
      .filter((n) => n.card === id)
      .map((n) => `${TELL[n.k][0]}：${mdPlain(n.text)}`),
  };
  return Object.entries(o)
    .filter(([, v]) => v && (!Array.isArray(v) || v.length))
    .map(([k, v]) => `${k}：${Array.isArray(v) ? v.join('；') : v}`)
    .join('\n');
}
