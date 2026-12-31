import { answerQ, fileQ } from '../core/actions.ts';
import { st } from '../core/cards.ts';
import { app, board, inBoard, nameOf } from '../core/context.ts';
import { act, asAgent, emit, setRead } from '../core/log.ts';
import { makeBoard, stories } from '../core/make.ts';
import { isTask } from '../core/state.ts';
import { ago, dayAt, MIN } from '../core/time.ts';
import { shortT, uid } from '../core/util.ts';
import { past } from './scenes.ts';
import { after } from './sim.ts';
import { STORIES } from './stories.ts';

/* =========================================================
   第 9 部分：示例内容。三个项目、六个看板，数字和剧情都是模拟的
   ========================================================= */
/* 搭一个看板常用的几种卡 */
export const kit = () => {
  const P = (by, card, t, pos?) => asAgent.place(by, card, pos, t);
  const running = (names, i) => {
    const s = st(names, i);
    s[i].s = 'run';
    return s;
  };
  return {
    P,
    D: (h, m) => dayAt(-2, h, m),
    Y: (h, m) => dayAt(-1, h, m),
    goal: (title, body, crit, t) =>
      P('user', { id: 'g1', kind: 'goal', lane: 'anchor', title, short: shortT(title, 10), body, crit }, t),
    rule: (id, title, why, t) => P('user', { id, kind: 'constraint', lane: 'anchor', title, short: title, why }, t),
    dec: (id, title, why, rejected, t) =>
      P(
        'user',
        {
          id,
          kind: 'decision',
          lane: 'decision',
          status: 'active',
          title,
          short: shortT(title, 10),
          why,
          rejected,
          decidedAt: t,
        },
        t,
      ),
    note: (text, t) => P('user', { id: 'n1', kind: 'note', lane: 'anchor', text, short: shortT(text, 10) }, t),
    guess: (a, id, title, why, t) =>
      P(a, { id, kind: 'assumption', lane: a, status: 'open', title, short: title, why }, t),
    was: (a, id, title, line, t) =>
      P(
        a,
        {
          id,
          kind: 'activity',
          lane: a,
          status: 'done',
          title,
          short: title,
          progress: 1,
          doneLine: line,
          started: t - 50 * MIN,
          finished: t,
        },
        t,
      ),
    run: (a, id, title, names, i, t, more) =>
      P(
        a,
        {
          id,
          kind: 'activity',
          lane: a,
          status: 'running',
          title,
          short: title,
          started: t,
          steps: running(names, i),
          stepNote: names[i],
          frac: 0.3,
          progress: (i + 0.3) / names.length,
          ...more,
        },
        t,
      ),
    plan: (a, id, title, names, t, deps = []) => {
      P(
        a,
        { id, kind: 'plan', lane: a, status: 'todo', title, short: title, ...(names ? { steps: st(names) } : {}) },
        t,
      );
      deps.forEach((d) => asAgent.link(a, id, d, '依赖', t));
    },
    res: (a, id, from, title, look, t, more) => {
      P(a, { id, kind: 'result', lane: a, title, short: title, look, review: 'pending', ...more }, t, { after: from });
      asAgent.link(a, from, id, '产出', t);
    },
    ask: (a, q, t) => P(a, { kind: 'question', lane: a, status: 'open', stuck: [a], ...q }, t),
    talk: (tid, o, msgs) =>
      msgs.forEach(([by, text, t], i) => emit({ type: 'comment', by, tid, text, t, ...(i ? {} : o) })),
  };
};

const SEEDS = {
  /* 睡眠分期 / 实验 */
  sleep() {
    const { P, D, Y, talk } = kit(),
      U = asAgent.update;
    const done = (a, id, line, t, warn?) =>
      U(a, id, { status: 'done', progress: 1, doneLine: line, finished: t, ...(warn ? { doneWarn: true } : {}) }, t);
    const job = (a, id, title, t, more = {}) =>
      P(
        a,
        { id, kind: 'activity', lane: a, status: 'running', title, short: title, progress: 0, started: t, ...more },
        t,
      );
    // 前天：目标、约束、最初的决策
    P(
      'user',
      {
        id: 'g1',
        kind: 'goal',
        lane: 'anchor',
        short: '单导联分期',
        title: '单导联 EEG 睡眠分期',
        body: '评估模型在其他数据集上的性能',
        crit: '报告准确率、F1、κ；支持一键复现',
      },
      D(9, 40),
    );
    P(
      'user',
      { id: 'c2', kind: 'constraint', lane: 'anchor', short: '单卡 24 GB', title: '单卡 24 GB', why: '仅有一张显卡' },
      D(9, 46),
    );
    P(
      'user',
      {
        id: 'c3',
        kind: 'constraint',
        lane: 'anchor',
        short: '可复现',
        title: '可复现',
        why: '配置、种子与数据纳入 git 管理',
      },
      D(9, 48),
    );
    P(
      'user',
      {
        id: 'd1',
        kind: 'decision',
        lane: 'decision',
        status: 'active',
        short: '训练 Sleep-EDF',
        title: '训练：Sleep-EDF',
        why: '公开且标注完整',
        rejected: ['MASS', '20 人旧版'],
        decidedAt: D(10, 5),
      },
      D(10, 5),
    );
    P(
      'user',
      {
        id: 'd2',
        kind: 'decision',
        lane: 'decision',
        status: 'active',
        short: '单导联 Fpz-Cz',
        title: '仅用 Fpz-Cz',
        why: '接近可穿戴设备的条件',
        rejected: ['增加 EOG'],
        decidedAt: D(10, 12),
      },
      D(10, 12),
    );
    P(
      'user',
      {
        id: 'd3',
        kind: 'decision',
        lane: 'decision',
        status: 'active',
        short: '外部测试 SHHS',
        title: '外部测试：SHHS',
        why: '样本量大',
        rejected: [],
        decidedAt: D(10, 20),
      },
      D(10, 20),
    );
    const old = (a, id, title, line, d, h) => {
      const t = dayAt(-d, h, 0);
      P(
        a,
        {
          id,
          kind: 'activity',
          lane: a,
          status: 'done',
          title,
          short: title,
          progress: 1,
          doneLine: line,
          started: t - 80 * MIN,
          finished: t,
        },
        t,
      );
    };
    old('data', 'dp1', '检索公开数据', '9 个可用', 5, 11);
    old('data', 'dp2', '比较标注标准', 'R&K 与 AASM 两套标准', 5, 16);
    old('data', 'dp3', '读取样例', '格式均为 EDF', 4, 15);
    old('data', 'dp4', '编写下载脚本', '支持断点续传', 3, 17);
    asAgent.link('data', 'dp1', 'd1', '依据', D(10, 6));
    asAgent.link('data', 'dp1', 'd3', '依据', D(10, 21));
    asAgent.link('data', 'dp2', 'd2', '依据', D(10, 13));
    job('data', 'da1', '下载 Sleep-EDF', D(10, 30));
    talk('t1', { card: 'd1', to: 'lit' }, [
      ['user', '为什么没有使用 ST 部分？', D(10, 41)],
      ['lit', 'ST 部分仅有 22 人，且受试者服用过安眠药。', D(10, 43)],
    ]);
    job('lit', 'la1', '调研评测方法', D(11, 0));
    done('data', 'da1', '153 晚', D(14, 10));
    done('lit', 'la1', '14 篇', D(16, 30));
    P(
      'lit',
      {
        id: 'lr1',
        kind: 'result',
        lane: 'lit',
        short: '评测方法',
        title: '5 篇论文进行过跨数据集评测',
        look: '导联对齐方法不统一',
        files: ['评测方法.md'],
        review: 'pending',
      },
      D(16, 32),
      { after: 'la1' },
    );
    asAgent.link('lit', 'la1', 'lr1', '产出', D(16, 32));
    act('ok', 'lr1', { review: 'ok' }, D(18, 5));
    // 昨天：预处理、一次提问、SHHS 被拒、换外部数据
    job('data', 'da3', '预处理 Sleep-EDF', Y(9, 40), { progress: 0.3 });
    P(
      'data',
      {
        id: 'q0',
        kind: 'question',
        lane: 'data',
        status: 'open',
        short: 'S3、S4 合并方式',
        title: 'S3、S4 是否合并？',
        context: '现有标注采用 R&K，新标准为 AASM',
        blocks: ['da3'],
        stuck: ['data'],
        options: [
          {
            label: '并为 N3',
            rec: true,
            detail: '与 AASM 一致',
            decision: 'S3、S4 并为 N3',
            short: 'S3、S4 并为 N3',
            why: '与 AASM 一致',
          },
          {
            label: '保留六类',
            detail: '与其他数据集不一致',
            decision: '保留 R&K 六类',
            short: '六类',
            why: '分类更细',
          },
        ],
      },
      Y(11, 30),
      { after: 'da3' },
    );
    asAgent.link('data', 'q0', 'da3', '卡住', Y(11, 30));
    U('data', 'da3', { status: 'waiting', waitFor: 'q0' }, Y(11, 31));
    answerQ('q0', 0, Y(11, 42));
    fileQ('q0', Y(11, 43));
    U('data', 'da3', { status: 'running', waitFor: null }, Y(11, 43));
    job('exp', 'ea1', '冒烟测试', Y(13, 0), { progress: 0.2 });
    done('data', 'da3', '153 晚 · 五类', Y(13, 20));
    job('data', 'da2', '申请 SHHS', Y(14, 0), { progress: 0.5 });
    done('data', 'da2', '不受理：地区限制', Y(15, 50), true);
    P(
      'data',
      {
        id: 'q5',
        kind: 'question',
        lane: 'data',
        status: 'open',
        short: '替代数据集',
        title: 'SHHS 无法获取，采用哪个数据集替代？',
        context: '需可公开获取，且导联不同',
        stuck: ['data'],
        options: [
          {
            label: 'ISRUC + DOD',
            rec: true,
            detail: '均可直接下载',
            decision: '外部测试：ISRUC + DOD',
            short: '外部测试 ISRUC、DOD',
            why: '公开且导联不同',
            supersedes: 'd3',
          },
          {
            label: '仅用 ISRUC',
            detail: '工作量小，结论较弱',
            decision: '外部测试：ISRUC',
            short: '外部测试 ISRUC',
            why: '工作量小',
            supersedes: 'd3',
          },
          {
            label: 'MASS',
            detail: '需要申请',
            decision: '外部测试：MASS',
            short: '外部测试 MASS',
            why: '质量高',
            supersedes: 'd3',
          },
        ],
      },
      Y(15, 52),
      { after: 'da2' },
    );
    answerQ('q5', 0, Y(16, 25));
    fileQ('q5', Y(16, 26));
    asAgent.link('data', 'da2', 'q5', '依据', Y(16, 26));
    P(
      'user',
      {
        id: 'c1',
        kind: 'constraint',
        lane: 'anchor',
        short: '仅用公开数据',
        title: '仅用公开数据',
        why: 'NSRR 有地区限制',
      },
      Y(16, 30),
      { after: 'g1' },
    );
    done('exp', 'ea1', '每折 18 分钟', Y(17, 40));
    P(
      'data',
      {
        id: 'da5',
        kind: 'plan',
        lane: 'data',
        status: 'todo',
        short: '下载 DOD',
        title: '下载 DOD',
        steps: st(['DOD-H', 'DOD-O', '校验']),
      },
      Y(18, 10),
    );
    P(
      'exp',
      {
        id: 'ea5',
        kind: 'plan',
        lane: 'exp',
        status: 'todo',
        short: '跨数据集测试',
        title: '跨数据集测试',
        steps: st(['载入', '推理', '计算指标', '编写报告']),
      },
      Y(18, 12),
    );
    // 今天：三条线都在跑
    job('exp', 'ea3', '基线 5 折', ago(72), {
      progress: 0.42,
      frac: 0.52,
      stepNote: '第 3 折',
      steps: st(['第 1 折', '第 2 折', '第 3 折', '第 4 折', '第 5 折', '汇总'], 2),
      metric: 'F1 0.78 · 0.77',
      tool: 'python train.py --folds 5 --seed 42',
    });
    asAgent.file('exp', 'ea3', 'exp', { after: 'ea1' }, ago(72));
    asAgent.link('exp', 'ea5', 'ea3', '依赖', ago(71));
    P(
      'exp',
      {
        id: 'ea4',
        kind: 'assumption',
        lane: 'exp',
        status: 'open',
        short: '按受试者划分',
        title: '按受试者划分 5 折',
        why: '同一受试者的两晚数据不拆分',
      },
      ago(66),
      { before: 'ea3' },
    );
    asAgent.link('exp', 'ea4', 'ea3', '依据', ago(66));
    P(
      'user',
      { id: 'n1', kind: 'note', lane: 'anchor', short: '优先关注 N3、REM', text: '优先关注 N3 和 REM，N1 不单独调整' },
      ago(55),
    );
    for (const a of ['exp', 'data', 'lit']) asAgent.ack(a, 'n1', a === 'exp' ? '已读取' : null, ago(54));
    P(
      'user',
      {
        id: 'n2',
        kind: 'note',
        lane: 'anchor',
        tone: 'blue',
        short: '导联位置',
        text: '**导联位置**\nFpz-Cz 与 F4-A1 均覆盖额区，优先比较；C4-A1 位于中央区，用作对照',
        media: [
          { id: 'm1', t: 'image', name: '导联位置.svg', type: 'image/svg+xml', w: 640, h: 430, src: 'demo:leads' },
        ],
      },
      ago(50),
    );
    for (const a of ['exp', 'data']) asAgent.ack(a, 'n2', a === 'exp' ? '已读取' : null, ago(49));
    job('data', 'da4', '预处理 ISRUC', ago(38), {
      progress: 0.4,
      frac: 0,
      stepNote: '选导联',
      steps: st(['下载', '对齐标注', '选导联', '切段', '质检'], 2),
      tool: 'python prep/isruc.py --fs 100',
    });
    asAgent.file('data', 'da4', 'data', { before: 'da5' }, ago(38));
    asAgent.link('exp', 'ea5', 'da4', '依赖', ago(37));
    talk('t2', { card: 'da4', part: 'step:s1', label: '第 2 步 · 对齐标注', to: 'data' }, [
      ['user', '采样率是否已统一？', ago(31)],
      ['data', '已统一为 100 Hz，原始采样率为 200 Hz。', ago(30)],
    ]);
    job('lit', 'la2', '阅读 DOD 说明', ago(25), {
      progress: 0.3,
      frac: 0.2,
      stepNote: '查看导联',
      steps: st(['收集资料', '查看导联', '查看评分', '整理笔记'], 1),
    });
  },

  /* 睡眠分期 / 论文 */
  paper() {
    const k = kit(),
      { Y } = k;
    k.goal('跨数据集短文', '四页内阐明一个问题', '图表完整，可复现', Y(10, 0));
    k.rule('c1', '4 页以内', '会议限制', Y(10, 2));
    k.rule('c2', '双盲', '不得透露作者身份', Y(10, 3));
    k.dec('d1', '主线：性能下降的来源', '比提升分数更有价值', ['追求最高分数', '提出新网络'], Y(10, 20));
    k.dec('d2', '优先撰写方法', '内容最稳定', [], Y(10, 24));
    k.was('write', 'w1', '拟定提纲', '6 节', Y(14, 0));
    k.was('fig', 'f1', '绘制流程图', '分三步说明', Y(17, 0));
    k.res('fig', 'fr1', 'f1', '流程图', '分三步说明', Y(17, 2), { files: ['flow.svg'] });
    k.run('write', 'w2', '撰写方法', ['数据', '模型', '训练', '指标'], 1, ago(48), {
      pace: 26000,
      out: { title: '方法初稿', look: '两页半，需压缩', files: ['method.tex'] },
    });
    k.run('cite', 'k1', '核对引用', ['收集', '比对', '调整格式'], 1, ago(35), { pace: 30000, fin: '28 条' });
    k.guess('cite', 'k2', '按 IEEE 格式', '会议模板', ago(34));
    k.run('fig', 'f2', '绘制结果图', ['提取数据', '绘图', '调整配色'], 0, ago(20), {
      pace: 24000,
      out: { title: '结果图', look: 'REM 下降最多', files: ['result.pdf'] },
    });
    k.plan('write', 'w3', '撰写引言', ['背景', '研究空白', '方法'], ago(18));
    k.plan('write', 'w4', '撰写结论', null, ago(17), ['f2']);
    k.talk('t1', { card: 'fr1', to: 'fig' }, [
      ['user', '箭头能否加粗？', ago(15)],
      ['fig', '已加粗，文件已更新。', ago(14)],
    ]);
  },

  /* 睡眠分期 / 汇报 */
  talk() {
    const k = kit(),
      { Y } = k;
    k.goal('周五组会', '十分钟内完成汇报', '每页一个结论', Y(19, 0));
    k.rule('c1', '10 页以内', '时间有限', Y(19, 1));
    k.dec('d1', '先说明结论', '听众优先关注结果', ['按时间顺序说明'], Y(19, 5));
    k.was('ppt', 'p1', '选模板', '白底', Y(20, 0));
    k.run('say', 's1', '撰写讲稿', ['开场', '方法', '结果', '总结'], 1, ago(30), {
      pace: 28000,
      out: { title: '讲稿', look: '约 9 分钟', files: ['讲稿.md'] },
    });
    k.run('ppt', 'p2', '排版', ['封面', '方法页', '结果页'], 1, ago(22), {
      pace: 32000,
      out: { title: '幻灯片', look: '9 页', files: ['组会.pptx'] },
    });
    k.plan('say', 's2', '计时排练', null, ago(21));
    k.plan('ppt', 'p3', '导出 PDF', null, ago(20));
    k.note('图表放大，文字精简', ago(12));
    for (const a of ['say', 'ppt']) asAgent.ack(a, 'n1', a === 'ppt' ? '已读取' : null, ago(11));
  },

  /* 记账 App / 开发 */
  dev() {
    const k = kit(),
      { D, Y } = k;
    k.goal('记账 1.0', '三步完成一笔记账', '支持离线使用，无闪退', D(9, 0));
    k.rule('c1', '数据保存在本机', '隐私', D(9, 2));
    k.rule('c2', '不强制登录', '降低使用门槛', D(9, 3));
    k.dec('d1', '采用 SQLite', '支持离线，稳定', ['云数据库'], D(9, 30));
    k.dec('d2', '移除社区功能', '使用率低', ['保留社区功能'], D(9, 40));
    past(k, 'web', [
      [12, 15, 'up1', '搭建工程', '可运行'],
      [11, 16, 'up2', '底部导航', '四个标签'],
      [9, 17, 'up3', '分类图标', '24 个'],
      [7, 15, 'up4', '深色模式', '跟随系统'],
      [5, 16, 'up5', '数字键盘', '支持加减运算'],
    ]);
    past(k, 'api', [
      [12, 11, 'vp1', '选数据库', 'SQLite'],
      [10, 16, 'vp2', '备份格式', 'JSON'],
      [8, 11, 'vp3', '迁移脚本', '支持回退'],
      [6, 15, 'vp4', '加密存储', '使用系统钥匙串'],
    ]);
    k.was('web', 'u1', '首页', '已合并', D(18, 0));
    k.was('api', 'v1', '数据表', '5 张', D(17, 0));
    k.was('qa', 'x1', '冒烟测试', '42 项', Y(16, 0));
    k.res('qa', 'xr1', 'x1', '2 个问题', '金额小数点丢失', Y(16, 5), {
      metrics: [
        { k: '通过', v: '40' },
        { k: '失败', v: '2' },
      ],
      files: ['report.html'],
    });
    k.run('web', 'u2', '记账页', ['键盘', '分类', '保存'], 1, ago(52), {
      pace: 27000,
      out: { title: '记账页', look: '三步完成', files: ['add.tsx'] },
    });
    k.run('api', 'v2', '导出 CSV', ['接口', '编码', '测试'], 0, ago(33), {
      pace: 29000,
      fin: '中文显示正常',
      trap: {
        k: 's1',
        tries: 3,
        error: "UnicodeEncodeError: 'gbk' codec can't encode character '\\u20b9' in position 41",
      },
    });
    k.ask(
      'web',
      {
        id: 'q1',
        short: '月报位置',
        title: '月报应放在哪个位置？',
        blocks: ['u3'],
        options: [
          {
            label: '首页',
            rec: true,
            detail: '打开即可查看',
            decision: '月报放首页',
            short: '月报放首页',
            why: '打开即可查看',
          },
          {
            label: '单独页面',
            detail: '首页更简洁',
            decision: '月报使用单独页面',
            short: '月报单独页',
            why: '首页更简洁',
          },
          { label: '暂不实现', detail: '节省两天', decision: '月报暂不实现', short: '暂不做月报', why: '节省两天' },
        ],
      },
      ago(26),
    );
    k.plan('web', 'u3', '月报页', ['提取数据', '绘图'], ago(25));
    asAgent.link('web', 'q1', 'u3', '卡住', ago(25));
    k.plan('api', 'v3', '自动备份', null, ago(24));
    k.plan('qa', 'x2', '回归测试', ['手机', '平板'], ago(23), ['u2', 'v2']);
    emit({
      type: 'tell',
      by: 'qa',
      nid: 'n1t',
      id: 'x1',
      k: 'found',
      text: '横屏时，键盘会遮挡保存按钮。该问题不在本次测试范围内，已记录，未修改。仅影响平板，预计半小时可修复。',
      ops: [{ t: '分配给前端', do: 'task', title: '修复横屏时保存按钮被遮挡的问题', to: 'web' }],
      t: ago(21),
    });
    k.talk('t1', { card: 'd1', to: 'api' }, [
      ['user', '后续如需同步，如何处理？', ago(19)],
      ['api', '已预留导出接口，更换数据库时无需修改页面。', ago(18)],
    ]);
  },

  /* 记账 App / 上架 */
  ship() {
    const k = kit(),
      { Y } = k;
    k.goal('商店上架', '一次通过审核', '', Y(11, 0));
    k.rule('c1', '年前上线', '配合年初的记账高峰', Y(11, 1));
    k.dec('d1', '优先上架安卓', '审核周期短', ['两端同时上架'], Y(11, 10));
    k.was('law', 'l1', '注册账号', '已通过', Y(15, 0));
    k.guess('law', 'l2', '分级 4+', '没有敏感内容', ago(44));
    k.run('art', 'm1', '商店截图', ['选页', '截图', '添加文字'], 1, ago(40), {
      pace: 31000,
      out: { title: '商店截图', look: '6 张', files: ['shots.zip'] },
    });
    k.plan('art', 'm2', '撰写简介', null, ago(38));
    k.P(
      'law',
      {
        id: 'l4',
        kind: 'activity',
        lane: 'law',
        status: 'waiting',
        title: '办理软件著作权',
        short: '软件著作权',
        started: dayAt(-7, 10, 0),
        progress: 0.7,
        steps: [
          { k: 's0', t: '撰写说明书', s: 'done' },
          { k: 's1', t: '提交', s: 'done' },
          { k: 's2', t: '等待审核', s: 'run' },
        ],
        stepNote: '等待审核',
        ext: {
          who: '版权中心',
          what: '审核',
          since: dayAt(-5, 15, 0),
          eta: dayAt(1, 17, 0),
          note: '国内安卓商店均要求此证书。加急仅可提前一天，因此未申请加急。',
        },
        pace: 9000,
        fin: '已取得证书',
      },
      dayAt(-5, 15, 0),
    );
    k.plan('law', 'l3', '提交审核', null, ago(37), ['m1', 'l4']);
  },

  /* 京都旅行 / 行程 */
  trip() {
    const k = kit(),
      { D, Y } = k;
    k.goal('京都五日', '行程宽松', '每日不超过三处', D(20, 0));
    k.rule('c1', '预算 8000', '包含机票', D(20, 1));
    k.rule('c2', '减少步行', '与父母同行', D(20, 2));
    k.dec('d1', '四月上旬出行', '正值樱花季', ['五月黄金周'], D(20, 10));
    k.was('way', 'r1', '列出景点', '18 处', Y(21, 0));
    k.run('way', 'r2', '规划每日路线', ['第一天', '第二天', '第三天', '第四天', '第五天'], 1, ago(29), {
      pace: 25000,
      out: { title: '五天路线', look: '第三天最宽松', files: ['路线.pdf'] },
    });
    k.run('book', 'h1', '比较酒店', ['搜索', '筛选', '比价'], 1, ago(27), { pace: 22000, fin: '3 家入围' });
    k.plan('book', 'h2', '购买机票', ['比价', '下单'], ago(26));
    k.ask(
      'book',
      {
        id: 'q1',
        short: '父母的护照',
        title: '需要父母两本护照的首页',
        context: '出票需使用护照上的拼音，拼写有误将无法登机。另需确认有效期至明年十月以后。',
        need: {
          done: '已提供父母的护照',
          items: [{ t: '父亲的护照首页', d: '需拍摄清晰，四角完整' }, { t: '母亲的护照首页' }],
          where: '家庭相册 / 证件',
        },
        options: [],
        blocks: ['h2'],
      },
      ago(24),
    );
    asAgent.link('book', 'q1', 'h2', '卡住', ago(24));
    k.note('清水寺安排在清晨', ago(9));
    for (const a of ['way', 'book']) asAgent.ack(a, 'n1', a === 'way' ? '已读取' : null, ago(8));
  },
  free() {},
};

/* ---------- 各看板自己的剧情：做到哪一步会提什么问题 ---------- */
export const askOnce = (a, ready, q, afterId) => {
  if (!board.state.ever[q.id] && ready())
    after('ask' + q.id, a, 1500, () =>
      asAgent.place(a, { kind: 'question', lane: a, status: 'open', stuck: [a], ...q }, { after: afterId }),
    );
};

export const stepsDone = (id, n) => {
  const c = board.state.cards[id];
  return !!c && ((c.steps || []).filter((s) => s.s === 'done').length >= n || c.status === 'done');
};

export const QT = {
  id: 'qt',
  short: '标题选择',
  title: '采用哪个标题？',
  options: [
    {
      label: '换个数据集，还剩多少',
      rec: true,
      detail: '易于记忆',
      decision: '标题：换个数据集，还剩多少',
      short: '标题已定',
      why: '直观易懂',
    },
    {
      label: '睡眠分期的跨库落差',
      detail: '表述正式',
      decision: '标题：睡眠分期的跨库落差',
      short: '标题已定',
      why: '表述正式',
    },
  ],
};

export const QH = {
  id: 'qh',
  short: '住宿区域',
  title: '选择哪个住宿区域？',
  context: '三家均在预算内',
  options: [
    { label: '京都站', rec: true, detail: '交通便利', decision: '住京都站', short: '住京都站', why: '交通便利' },
    { label: '祇园', detail: '氛围好，价格较高', decision: '住祇园', short: '住祇园', why: '氛围好' },
    { label: '岚山', detail: '安静，距离较远', decision: '住岚山', short: '住岚山', why: '安静' },
  ],
};

/* 空看板写下目标以后：每个 agent 先列几步，第一个再问一件最要紧的事 */
function kickoff(a) {
  const g = Object.values(board.state.cards).find((c) => c.kind === 'goal');
  if (!g || app.seeding || Object.values(board.state.cards).some((c) => isTask(c) && !c.id.startsWith('k_'))) return;
  const i = board.agentIds.indexOf(a),
    id = 'k_' + a,
    one = board.agentIds.length < 2,
    OUT = [
      { title: '分三步执行', look: '先搭建框架，再填充内容，最后自查', files: ['计划.md'] },
      { title: '第一版', look: '已可使用，细节待完善', files: ['第一版.md'] },
    ],
    T = one
      ? [
          ['拆解步骤', ['理解目标', '列出步骤', '确定顺序']],
          ['制作初版', ['搭建框架', '填充内容', '自查']],
          ['对照目标核查', null],
        ]
      : [
          [`${nameOf(a)}：列出待办事项`, ['理解目标', '列出清单', '确定顺序']],
          [`${nameOf(a)}：制作初版`, null],
        ];
  T.forEach(([t, st0], j) => {
    if (!board.state.ever[id + j])
      after(id + j, a, 1500 + i * 700 + j * 900, () => {
        asAgent.place(a, {
          id: id + j,
          kind: 'plan',
          lane: a,
          status: 'todo',
          title: t,
          short: shortT(t, 12),
          ...(st0 ? { steps: st(st0) } : {}),
          pace: 5200,
          ...(OUT[j] ? { out: OUT[j] } : { fin: '目标要求均已满足' }),
        });
        if (j) asAgent.link(a, id + j, id + (j - 1), '依赖');
        else asAgent.link(a, 'g1', id + j, '影响');
      });
  });
  if (!i && board.state.ever[id + (T.length - 1)] && !board.state.ever.k_q)
    after('k_q', a, 1600, () => {
      asAgent.place(a, {
        id: 'k_q',
        kind: 'question',
        lane: a,
        status: 'open',
        stuck: [a],
        short: '首批用户',
        title: '首批面向哪些用户？',
        context: '确定后才能安排优先开发的部分。',
        blocks: [id + '1'],
        options: [
          { label: '首先自用', rec: true, detail: '最快', decision: '首先自用', short: '首先自用', why: '可最快试用' },
          {
            label: '小范围用户',
            detail: '可收集反馈',
            decision: '首先面向小范围用户',
            short: '小范围试用',
            why: '尽早收集反馈',
          },
          { label: '直接公开', detail: '需功能完整', decision: '直接公开', short: '直接公开', why: '时间紧迫' },
        ],
      });
      asAgent.link(a, 'k_q', id + '1', '卡住');
    });
}

export function addStories() {
  Object.assign(stories, STORIES);
  for (const k of ['free'])
    stories[k].beats = new Proxy(
      {},
      { get: (_, a) => (typeof a === 'string' && board.agentIds.includes(a) ? () => kickoff(a) : undefined) },
    );
}

/* 示例便签上的图：用代码画，不另带文件 */
export const DEMO_PIC = {
  leads: () => {
    const X = (x) => (196 + x * 152).toFixed(1),
      Y = (y) => (222 - y * 152).toFixed(1),
      P = {
        Fp1: [-0.25, 0.76],
        Fpz: [0, 0.8],
        Fp2: [0.25, 0.76],
        F7: [-0.65, 0.47],
        F3: [-0.33, 0.42],
        Fz: [0, 0.4],
        F4: [0.33, 0.42],
        F8: [0.65, 0.47],
        T3: [-0.8, 0],
        C3: [-0.4, 0],
        Cz: [0, 0],
        C4: [0.4, 0],
        T4: [0.8, 0],
        T5: [-0.65, -0.47],
        P3: [-0.33, -0.42],
        Pz: [0, -0.4],
        P4: [0.33, -0.42],
        T6: [0.65, -0.47],
        O1: [-0.25, -0.76],
        Oz: [0, -0.8],
        O2: [0.25, -0.76],
        A1: [-1.09, 0],
        A2: [1.09, 0],
      };
    const L = [
        ['Fpz', 'Cz', '#4b4fd6', 'Fpz-Cz', '训练数据', [0.1, 0.4]],
        ['F4', 'A1', '#d97706', 'F4-A1', '外部测试', [-0.42, 0.4]],
        ['C4', 'A1', '#0f9d8a', 'C4-A1', '外部测试', [-0.34, -0.26]],
      ],
      hot: Record<string, any> = {};
    L.forEach(([a, b, c]: any) => {
      hot[a] = c;
      hot[b] = hot[b] ? '#3f4047' : c;
    });
    hot.Cz = L[0][2];
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="430" viewBox="0 0 640 430" font-family="-apple-system,'PingFang SC','Microsoft YaHei',sans-serif"><rect width="640" height="430" fill="#fbfaf7"/><g fill="none" stroke="#c9c6bd" stroke-width="2"><path d="M176 72.5q20-30 40 0" stroke-linejoin="round"/><path d="M44 200q-17 22 0 44M348 200q17 22 0 44"/><circle cx="196" cy="222" r="152" fill="#fff"/><g stroke-dasharray="3 6"><circle cx="196" cy="222" r="121.6"/><path d="M196 70v304M44 222h304"/></g></g>` +
      L.map(
        ([a, b, c, , , q]: any) =>
          `<path d="M${X(P[a][0])} ${Y(P[a][1])}Q${X(q[0])} ${Y(q[1])} ${X(P[b][0])} ${Y(P[b][1])}" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`,
      ).join('') +
      Object.entries(P)
        .map(([n, [x, y]]) => {
          const c = hot[n],
            r = c ? 17 : 11;
          return `<circle cx="${X(x)}" cy="${Y(y)}" r="${r}" fill="${c || '#eeece6'}"${c ? ' stroke="#fff" stroke-width="2.5"' : ''}/><text x="${X(x)}" y="${(+Y(y) + (c ? 4.6 : 3.4)).toFixed(1)}" text-anchor="middle" font-size="${c ? 12.5 : 9.5}" font-weight="${c ? 700 : 500}" fill="${c ? '#fff' : '#8b8c91'}">${n}</text>`;
        })
        .join('') +
      L.map(
        ([, , c, t, d], i) =>
          `<g transform="translate(424 ${132 + i * 84})"><path d="M0 0h30" stroke="${c}" stroke-width="6" stroke-linecap="round"/><text x="46" y="8" font-size="23" font-weight="650" fill="#1d1d1f">${t}</text><text x="46" y="35" font-size="18" fill="#6a6a6e">${d}</text></g>`,
      ).join('') +
      '</svg>'
    );
  },
};

const DEMO = [
  {
    id: 'p1',
    name: '睡眠分期',
    color: '#4b4fd6',
    boards: [
      {
        id: 'b1',
        name: '实验',
        story: 'sleep',
        agents: [
          ['data', '数据', '#0f9d8a', '下载、清洗、对齐'],
          ['exp', '实验', '#e0457b', '训练与评测'],
          ['lit', '文献', '#e07a1f', '检索文献、整理笔记'],
        ],
      },
      {
        id: 'b2',
        name: '论文',
        story: 'paper',
        agents: [
          ['write', '写作', '#8a55e0', '撰写正文'],
          ['fig', '配图', '#2f6fde', '绘图'],
          ['cite', '查证', '#e07a1f', '核对引用与数据'],
        ],
      },
      {
        id: 'b3',
        name: '汇报',
        story: 'talk',
        agents: [
          ['say', '讲稿', '#e0457b', '撰写讲稿、排练'],
          ['ppt', '幻灯片', '#0f9d8a', '排版'],
        ],
      },
    ],
  },
  {
    id: 'p2',
    name: '记账 App',
    color: '#d9480f',
    boards: [
      {
        id: 'b4',
        name: '开发',
        story: 'dev',
        agents: [
          ['web', '前端', '#2f6fde', '页面与交互'],
          ['api', '后端', '#0f9d8a', '数据与接口'],
          ['qa', '测试', '#e0457b', '测试与问题排查'],
        ],
      },
      {
        id: 'b5',
        name: '上架',
        story: 'ship',
        agents: [
          ['art', '素材', '#e07a1f', '截图与文案'],
          ['law', '审核', '#8a55e0', '账号与合规'],
        ],
      },
    ],
  },
  {
    id: 'p3',
    name: '京都旅行',
    color: '#2e9e4f',
    boards: [
      {
        id: 'b6',
        name: '行程',
        story: 'trip',
        agents: [
          ['way', '路线', '#4f8a10', '规划景点顺序'],
          ['book', '预订', '#2f6fde', '机票与酒店'],
        ],
      },
    ],
  },
];

export function seedExamples() {
  app.seeding = true;
  const projects = DEMO.map((p) => ({
    id: app.projects.some((x) => x.id === p.id) ? uid('p') : p.id,
    name: p.name,
    color: p.color,
    boards: p.boards.map((b) => b.id),
  }));
  app.projects.push(...projects);
  for (const p of DEMO)
    for (const d of p.boards) {
      const b = makeBoard({ ...d, agents: d.agents.map(([id, name, c, job]) => ({ id, name, c, job })) });
      inBoard(b, () => {
        SEEDS[d.story]();
        for (const t of Object.values(board.state.threads)) setRead(t.id, t.msgs.length);
      });
    }
  // 你和这几块看板的关系：哪块盯着、哪块放手、哪块先放下了，各停在哪
  for (const [id, m] of Object.entries<any>(MARKS)) {
    const b = app.boards[id];
    if (b)
      inBoard(b, () => {
        const t = Date.now() - m.h * 3600e3,
          k = board.log.reduce((a, e, i) => (e.t <= t ? i : a), 0);
        if (m.st) emit({ type: 'stance', by: 'user', v: m.st, t: board.log[0].t });
        b.seen = t;
        if (m.id) b.mark = { t, id: m.id, half: '', note: m.note || '', k };
        if (m.down) {
          const d = new Date();
          emit({ type: 'call', by: 'user', cid: 'kd', whole: true, at: dayAt(7 - ((d.getDay() + 6) % 7), 9, 0), t });
        }
      });
  }
  app.seeding = false;
  return projects;
}

const MARKS = {
  b2: { h: 19, id: 'd1', st: 'close' },
  b3: { h: 11, id: 'd1', down: 1 },
  b4: { h: 5, id: 'xr1', note: '小数点丢失的问题优先处理' },
  b5: { h: 15, st: 'free' },
  b6: { h: 26, id: 'd1', note: '母亲膝盖不适，确认每日可步行的时长' },
};
