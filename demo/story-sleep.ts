import { st, what } from '../core/cards.ts';
import { board } from '../core/context.ts';
import { asAgent } from '../core/log.ts';
import { speak } from '../core/tells.ts';
import { glue } from '../core/util.ts';
import { stepsDone } from './seed.ts';
import { after, CLS, isDone, locked, picked } from './sim.ts';

const BASE = [0.9, 0.47, 0.85, 0.84, 0.82];

const F4 = [0.84, 0.36, 0.77, 0.73, 0.62];

const C4 = [0.82, 0.33, 0.74, 0.7, 0.58];

const FOLD = ['0.78', '0.77', '0.79', '0.77', '0.79'];

const mean = (a): any => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(2);

const ser = (name, color, values) => ({ name, color, values });

const chName = () => {
  const o = picked('q1');
  return o === null ? 'F4、C4' : o < 0 ? what(board.state.cards.q1) : ['F4-A1', 'C4-A1', 'F4、C4'][o];
};

export const SCRIPT_SLEEP = {
  da4: {
    keep: 2,
    dur: (s) => (s.t === '选导联' && !board.state.ever.q1 ? 15500 : 4300),
    hold: (c, s) => s.t === '选导联' && !board.state.ever.q1 && c.frac >= 0.27,
    done: () => `100 人 · ${chName()}`,
  },
  da5: { dur: () => 8200, done: () => '80 晚' },
  da6: {
    dur: () => 9000,
    make: () =>
      picked('q2') === 0 ? { title: '预处理 DOD', short: '预处理 DOD', steps: ['选导联', '切段', '合并评分'] } : null,
    done: () => '80 晚',
  },
  ea3: {
    dur: (s) => (/折/.test(s.t) ? 9200 : 4400),
    tick: (ss) => {
      const n = Math.min(5, ss.filter((s) => s.s === 'done' && /折/.test(s.t)).length);
      return { metric: n ? 'F1 ' + FOLD.slice(0, n).join(' · ') : null };
    },
    result: () => ({
      id: 'er1',
      short: '基线结果',
      title: '基线结果',
      head: 'F1 0.78',
      metrics: [
        { k: '准确率', v: '0.83' },
        { k: 'F1', v: '0.78' },
        { k: 'κ', v: '0.75' },
      ],
      chart: { title: '各睡眠阶段的 F1', classes: CLS, series: [ser('Sleep-EDF', '#0b78b8', BASE)] },
      look: 'N1 最低',
      summary: `5 折平均，种子 42；${board.state.cards.ea4 ? board.state.cards.ea4.title : '按受试者划分'}`,
      files: ['baseline.md'],
    }),
  },
  ea5: {
    dur: () => 3300,
    result: () => {
      const o = picked('q1'),
        two = o === null || o === 2,
        only = o === 1 ? C4 : F4,
        nm = o === 1 ? 'C4' : o === -1 ? 'ISRUC' : 'F4',
        d = (v) => (0.78 - v).toFixed(2);
      return {
        id: 'er2',
        short: '跨数据集结果',
        title: '跨数据集结果',
        head: 'F1 0.78 → ' + mean(only),
        metrics: [{ k: 'Sleep-EDF', v: '0.78' }, { k: nm, v: mean(only) }, ...(two ? [{ k: 'C4', v: mean(C4) }] : [])],
        chart: {
          title: '更换数据集后各睡眠阶段的 F1',
          classes: CLS,
          series: [
            ser('Sleep-EDF', '#0b78b8', BASE),
            ser(nm, o === 1 ? '#a855f7' : '#f59e0b', only),
            ...(two ? [ser('C4', '#a855f7', C4)] : []),
          ],
        },
        look: two ? `下降 ${d(mean(F4))}；改用 C4 再下降 0.03` : `下降 ${d(mean(only))}，REM 降幅最大`,
        summary: '仅在 Sleep-EDF 上训练，直接在 ISRUC 100 人上测试',
        files: ['cross-isruc.md'],
      };
    },
  },
  ea6: {
    dur: () => 13000,
    hold: (c, s) => s.t === '等待 DOD' && !!board.state.cards.da6 && !isDone('da6'),
    make: () =>
      ({
        0: { title: '混合训练', short: '混合训练', steps: ['实现采样', '等待 DOD', '训练 5 折', '测试 ISRUC'] },
        1: { title: '测试时自适应', short: '自适应', steps: ['实现', '测试 ISRUC', '对比基线'] },
        2: { title: '增加 EOG 通道', short: '增加 EOG', steps: ['调整输入', '训练 5 折', '测试 ISRUC'] },
      })[picked('q2')] || {
        title: board.state.cards.q2 ? board.state.cards.q2.title : '改进',
        short: '改进',
        steps: ['列出方案', '执行方案', '测试 ISRUC'],
      },
    result: () => {
      const o = picked('q2'),
        b = picked('q1') === 1 ? C4 : F4,
        add = { 0: [2, 4, 3, 3, 11], 1: [1, 1, 1, 3, 4], 2: [2, 3, 1, 1, 11] }[o] || [1, 2, 1, 2, 5],
        now = b.map((v, i) => +(v + add[i] / 100).toFixed(2));
      return {
        id: 'er3',
        short: '改进结果',
        title: (board.state.cards.ea6 ? board.state.cards.ea6.title : '改进') + '结果',
        head: `F1 ${mean(b)} → ${mean(now)}`,
        metrics: [
          { k: '改进前', v: mean(b) },
          { k: '改进后', v: mean(now), d: '+' + (mean(now) - mean(b)).toFixed(2) },
        ],
        chart: {
          title: '改进前后各睡眠阶段的 F1',
          classes: CLS,
          series: [ser('改进前', '#f59e0b', b), ser('改进后', '#16a34a', now)],
        },
        look: `提升 ${(mean(now) - mean(b)).toFixed(2)}，REM 增幅最大`,
        files: ['improve.md'],
      };
    },
  },
  la2: {
    dur: () => 5000,
    result: () => ({
      id: 'lr2',
      short: 'DOD 评分',
      title: 'DOD 由 5 人评分',
      head: '可采用投票',
      look: '技师一致性可作为上限',
      summary: 'DOD-H 25 晚，DOD-O 55 晚，每晚 5 份',
      files: ['DOD 说明.md'],
    }),
  },
  la3: {
    dur: () => 11000,
    make: () => {
      const x = { 0: '混合训练', 1: '自适应', 2: 'EOG' }[picked('q2')] || '方法';
      return { title: glue('调研', x), short: glue('调研', x), steps: ['检索', '筛选', '整理'] };
    },
    result: () => ({
      id: 'lr3',
      short: '方法对照',
      title: glue(board.state.cards.la3 ? board.state.cards.la3.title.replace(/^调研\s*/, '') : '', '对照表'),
      head: '已整理成表',
      look: '最接近的已标出',
      files: ['方法对照.md'],
    }),
  },
};

const Q1 = {
  id: 'q1',
  kind: 'question',
  lane: 'data',
  status: 'open',
  short: '替代导联',
  title: 'ISRUC 没有 Fpz-Cz 导联，采用哪个替代？',
  context: '仅有额部、中央、枕部对乳突的导联',
  blocks: ['da4'],
  stuck: ['data'],
  options: [
    { label: 'F4-A1', detail: '位置最近', decision: 'ISRUC 采用 F4-A1', short: 'ISRUC 用 F4', why: '距 Fpz-Cz 最近' },
    { label: 'C4-A1', detail: '最常用', decision: 'ISRUC 采用 C4-A1', short: 'ISRUC 用 C4', why: '临床最常用' },
    {
      label: '两个均测试',
      rec: true,
      detail: '增加 40 分钟',
      decision: 'ISRUC 测试 F4 与 C4',
      short: 'F4、C4 均测试',
      why: '可区分数据与导联的影响',
    },
  ],
  plain: {
    t: '新数据缺少某一位置的电极，需要选择最接近的电极代替。',
    p: [
      '模型仅使用额部正中的电极，而新数据没有该位置。更换电极位置和更换受试者都会使分数下降；两个位置均测试，才能区分下降的原因。',
    ],
    o: ['额部偏右，位置最近，信号最相似', '头顶位置，临床最常用，便于与其他研究对照', '增加 40 分钟，结论最明确'],
  },
};

const Q2 = {
  id: 'q2',
  kind: 'question',
  lane: 'exp',
  status: 'open',
  short: '改进方案',
  title: '优先尝试哪种改进方案？',
  context: 'REM、N1 下降最多',
  stuck: ['exp'],
  options: [
    { label: '混合训练', detail: '约半天', decision: '优先尝试混合训练', short: '混合训练', why: '最直接' },
    {
      label: '自适应',
      rec: true,
      detail: '1 小时内',
      decision: '优先尝试测试时自适应',
      short: '自适应',
      why: '无需标签，耗时最短',
    },
    {
      label: '增加 EOG',
      detail: 'REM 提升明显',
      conflict: '与「仅用 Fpz-Cz」冲突',
      decision: '增加 EOG，改为双通道',
      short: '增加 EOG',
      why: 'REM 下降最多',
      supersedes: 'd2',
    },
  ],
  plain: {
    t: '模型应用到其他医院的数据后性能下降，需要选择优先采用的改进方案。',
    p: [
      '下降最多的是快速眼动期（REM，即做梦阶段）和浅睡期（N1，即刚入睡阶段）。三种方案均有先例，区别在于所需时间以及是否需要增加电极。',
    ],
    o: [
      '将两个数据集混合训练，最稳妥，需半天',
      '模型在新数据上自行调整，一小时内可得结果',
      '增加眼部电极，效果最好，但与“仅用一个电极”的约束冲突',
    ],
  },
};

const spawn = (a, id) => {
  const m = board.script[id].make();
  asAgent.place(a, { id, kind: 'plan', lane: a, status: 'todo', title: m.title, short: m.short, steps: st(m.steps) });
  asAgent.link(a, 'q2', id, '影响');
};

export const BEATS_SLEEP = {
  data() {
    const d = board.state.cards.da4;
    if (
      d &&
      d.status === 'running' &&
      !board.state.ever.q1 &&
      !locked('da4') &&
      board.script.da4.hold(d, d.steps.find((s) => s.s !== 'done') || {})
    )
      after('ask1', 'data', 1500, () => {
        asAgent.place('data', Q1, { after: 'da4' });
        asAgent.link('data', 'q1', 'da4', '卡住');
        asAgent.update('data', 'da4', { status: 'waiting', waitFor: 'q1' });
      });
    if (picked('q2') === 0 && !board.state.ever.da6)
      after('da6', 'data', 2000, () => {
        spawn('data', 'da6');
        if (board.state.cards.ea6) asAgent.link('data', 'ea6', 'da6', '依赖');
      });
  },
  exp() {
    if (
      stepsDone('ea3', 3) &&
      board.state.cards.ea3.status === 'running' &&
      !board.state.ever.tw &&
      !board.state.ever.twq
    )
      after('tw', 'exp', 1500, () =>
        speak('exp', {
          id: 'tw',
          card: 'ea3',
          k: 'way',
          text: '第 4 折已改用半精度训练。显存不足 2 GB，无法使用原批大小。两种精度已在第 1 折上对比，F1 相差仅 0.001，耗时减少约三成，不影响结论。',
          ask: '第 4 折改用半精度训练，是否同意？',
          ops: [{ t: '维持原方案', do: 'back' }],
        }),
      );
    const r = board.state.cards.er2;
    if (r && !r.stale && !board.state.ever.q2)
      after('ask2', 'exp', 3400, () => {
        asAgent.place('exp', Q2, { after: 'er2' });
        asAgent.link('exp', 'er2', 'q2', '依据');
      });
    if (picked('q2') !== null && !board.state.ever.ea6)
      after('ea6', 'exp', 1600, () => {
        spawn('exp', 'ea6');
      });
  },
  lit() {
    if (board.state.cards.lr2 && !board.state.ever.tf && !board.state.ever.tfq)
      after('tf', 'lit', 9000, () =>
        speak('lit', {
          id: 'tf',
          card: 'lr2',
          k: 'found',
          text: 'ISRUC 中有 8 名受试者的两份评分差异较大。原论文未提及，疑似标注时发生错位。该问题不在本任务职责范围内，暂未处理；如不剔除，外部测试的分数可能略微偏低。',
          ask: 'ISRUC 中 8 名受试者的评分不一致，是否剔除？',
          ops: [{ t: '交由数据核查', do: 'task', title: '核查 ISRUC 评分不一致的 8 名受试者', to: 'data' }],
        }),
      );
    const g = board.state.cards.g1;
    if (board.state.cards.lr2 && g && !g.suggest && !board.state.ever.sg1 && !locked('g1'))
      after('sg1', 'lit', 4200, () =>
        asAgent.suggest(
          'lit',
          'sg1',
          'g1',
          'crit',
          (g.crit ? g.crit + '；' : '') + '注明导联替换',
          '如不注明，他人无法对照',
        ),
      );
    if (picked('q2') !== null && !board.state.ever.la3) after('la3', 'lit', 2400, () => spawn('lit', 'la3'));
  },
};
