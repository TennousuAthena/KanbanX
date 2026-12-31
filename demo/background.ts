import type { Board } from '../core/types.ts';
import { recordedView, samples } from '../web/samples.ts';
import { collaborationKey, reportKey } from './runs.ts';

/* 开场和帮助共用同一份背景。只描述任务的起点，进度和结果以看板为准。 */
const recordedOverview = () =>
  '这里可以查看 Agent 的进度、决策和成品。' +
  Object.keys(samples.runs).length +
  ' 次运行均由 Agent 实际执行，任务数据和用户反馈由测试脚本提供。';

const overview =
  '多个 AI 助手（Agent）同时工作，进展和决定容易分散在不同对话里。在 KanbanX 上，助手按项目汇报进度，等你回复的问题集中在「待处理」。';

const examples = {
  sleep: {
    title: '睡眠分期',
    text: '三个 Agent 正在测试模型能否从脑电信号判断睡眠阶段。新数据少了一路信号，需要你选择替代方案。',
  },
  paper: {
    title: '睡眠分期 · 论文',
    text: '会议论文限四页，重点是解释更换数据集后，模型的表现为什么会下降。三个 Agent 分别负责写作、配图和核对引用。',
  },
  talk: {
    title: '睡眠分期 · 汇报',
    text: '周五组会只有十分钟。两个 Agent 分别准备讲稿和幻灯片，按每页一个结论安排内容，还要留出时间排练。',
  },
  dev: {
    title: '记账 App · 开发',
    text: '第一版要让人用三步记完一笔账，离线也能使用。前端、后端和测试分别推进，月报放在哪里会影响首页设计。',
  },
  ship: {
    title: '记账 App · 上架',
    text: '为赶上年初的记账高峰，团队计划年前先在安卓商店上架。提交前需要准备商店截图和审核材料。',
  },
  trip: {
    title: '京都旅行',
    text: '四月上旬，你准备和父母去京都五天。预算包含机票在内共 8000 元。为了减少步行，每天最多安排三处景点。',
  },
  x_back: {
    title: '老房装修',
    text: '你计划春节前入住，预算 18 万元。上次谈到客厅半墙的去留。十天后，橱柜交期和预算有何变化？',
  },
};

function runBackground(key: string) {
  const run = samples.runs[key];
  if (!run) return null;
  const goal = run.log.find((e) => e.card?.kind === 'goal')?.card;
  const text = goal?.body || goal?.title;
  return { title: run.name, icon: run.icon, text: text ? text.replace(/[。！？]?$/, '。') + run.why + '。' : run.why };
}

export function introView(resume: string, stale: boolean) {
  const report = runBackground(reportKey);
  const collaboration = runBackground(collaborationKey);
  const entries = [];
  if (report)
    entries.push({
      ...report,
      id: 'intro-go',
      action: stale ? '载入真实记录' : '查看报告',
      primary: !resume || stale,
    });
  if (!stale && collaboration) {
    entries.push({ ...collaboration, id: 'intro-real', action: '回放协作', primary: false });
  }
  if (!stale || !report)
    entries.push({
      title: '全部看板',
      text: '查看门店销量分析和店长群消息，对比两份记账月报，或阅读组会讲稿和幻灯片。',
      id: report ? 'intro-wall' : 'intro-go',
      icon: 'wall',
      action: stale ? '载入真实记录' : '查看全部',
      primary: !report,
    });
  return { overview: recordedOverview(), resume, stale, entries };
}

export function demoBackground(b: Board | null) {
  if (!b) return { title: '全部看板', text: recordedView() ? recordedOverview() : overview };
  const story = b.story;
  if (!story || story === 'free') return null;
  if (story.startsWith('x_r_')) return runBackground(story.slice('x_r_'.length));
  if (Object.hasOwn(examples, story)) return examples[story];
  const goal = Object.values(b.state.cards).find((c) => c.kind === 'goal');
  const text = goal?.body || goal?.crit;
  return text ? { title: goal.title, text } : null;
}
