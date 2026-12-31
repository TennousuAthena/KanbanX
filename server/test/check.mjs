/* 不用模型的检查：几秒跑完。改了 server/ 或 src/ 先跑它。  node server/test/check.mjs
   自己开一份临时的服务，用完删掉，不碰本机正式数据目录 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CARD_ICONS, glanceOf } from '../../core/icons.ts';
import { ICONS } from '../tools.mjs';
const SERVER = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'board.mjs'),
  TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'board-check-')),
  PORT = 20000 + Math.floor(Math.random() * 20000),
  U = `http://127.0.0.1:${PORT}`,
  ENV = {
    ...process.env,
    CLAUDE_PROJECT_DIR: '',
    BOARD_MET_SEC: '1',
    BOARD_HOME: path.join(TMP, 'home'),
    BOARD_PORT: String(PORT),
    BOARD_TEST: '1',
    BOARD_KEEP: '1',
    BOARD_TRACE: '',
  },
  wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0;
const bad = [];
const ok = (name, v, saw) => {
  if (v) pass++;
  else {
    bad.push(name);
    console.log('✗', name, saw === undefined ? '' : '\n   实际：' + String(saw).slice(0, 400));
  }
};
const serve = async () => {
  const p = spawn(process.execPath, [SERVER, 'serve'], { env: ENV, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    await wait(80);
    try {
      if ((await fetch(U + '/hello')).ok) break;
    } catch (e) {
      /* 还没开好 */
    }
  }
  return p;
};
const key = () => JSON.parse(fs.readFileSync(path.join(TMP, 'home/daemon.json'), 'utf8')).token,
  api = async (p, v, o = {}) =>
    fetch(U + p, {
      method: v ? 'POST' : 'GET',
      headers: { 'X-Board-Key': key(), 'Content-Type': 'application/json', ...o },
      body: v ? JSON.stringify(v) : undefined,
    }),
  J = async (p, v) => (await api(p, v)).json();
function agent(cwd, client = 'claude-code', env = {}) {
  const p = spawn(process.execPath, [SERVER], { cwd, env: { ...ENV, ...env }, stdio: ['pipe', 'pipe', 'inherit'] }),
    W = new Map();
  let buf = '',
    n = 0;
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (m.id !== undefined && W.has(m.id)) {
        W.get(m.id)(m);
        W.delete(m.id);
      }
    }
  });
  const req = (method, params = {}) =>
      new Promise((r) => {
        const id = ++n;
        W.set(id, r);
        p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      }),
    call = async (name, args = {}) => {
      const r = await req('tools/call', { name, arguments: args });
      return (r.result.isError ? '✗ ' : '') + r.result.content[0].text;
    };
  return {
    req,
    call,
    peek: async (event, more = {}) => {
      const j = JSON.parse(await call('board_peek', { event, ...more })),
        h = j.hookSpecificOutput || {};
      return h.permissionDecisionReason
        ? '拦：' + h.permissionDecisionReason
        : j.reason
          ? '留：' + j.reason
          : h.additionalContext
            ? '附：' + h.additionalContext
            : '';
    },
    init: () =>
      req('initialize', {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: client, version: '1' },
      }),
    end: () => p.stdin.end(),
  };
}
const dir = (n) => {
    const d = path.join(TMP, n);
    fs.mkdirSync(d, { recursive: true });
    return d;
  },
  board = async (name) => (await J('/api/state')).index.boards.find((b) => b.name === name),
  view = (b) => J('/api/test', { b, do: 'view' }),
  user = (b, k, x = {}) => J('/api/test', { b, do: k, ...x }).then((r) => r.r);
let srv = await serve();
try {
  /* 协议：新旧两代都认 */
  {
    const a = agent(dir('p'));
    const i = await a.init();
    ok(
      '旧协议握手',
      i.result.protocolVersion === '2025-11-25' && Buffer.byteLength(i.result.instructions) < 4096,
      JSON.stringify(i).slice(0, 200),
    );
    const M = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
      d = await a.req('server/discover', { _meta: M });
    ok(
      '新协议',
      d.result && d.result.resultType === 'complete' && d.result.supportedVersions.includes('2026-07-28'),
      JSON.stringify(d).slice(0, 200),
    );
    const e = await a.req('tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '1999-01-01' } });
    ok('不认识的版本报错', e.error && e.error.code === -32022);
    const L = (await a.req('tools/list')).result.tools;
    ok(
      '十个工具，看一眼的不列出来',
      L.length === 10 && !L.some((t) => t.name === 'board_peek'),
      L.map((t) => t.name),
    );
    ok('没开工先提醒', /尚未启动/.test(await a.call('board_plan', { tasks: [{ title: 'x' }] })));
    a.end();
  }
  /* 开工 */
  const D = dir('photo'),
    a = agent(D);
  await a.init();
  let t = await a.call('board_open', { board: '理照片', me: '开发' });
  ok('没目标不建', /尚无看板/.test(t), t);
  t = await a.call('board_open', {
    board: '理照片',
    me: '开发',
    goal: '三年的照片按日期排好',
    why: '用户周五要拿给他妈看',
    criteria: ['随便挑一天都在对的文件夹里', '不删原图', '说清要不要全换'],
    constraints: [{ title: '原图一张都不删' }, { title: '不装新的东西' }, { title: '不新增依赖，现有环境能跑' }],
  });
  ok('新建看板', /已新建看板「理照片」/.test(t), t);
  ok('不能怎样的挪到约束，“要不要”不算', /标准\*\*：随便挑一天都在对的文件夹里；说清要不要全换/.test(t), t);
  const b = (await board('理照片')).id;
  await a.call('board_open', { board: '理照片', me: '开发', why: '你周五要拿给你妈看，全堆在一个文件夹里' });
  {
    const L = (await view(b)).cards.filter((c) => c.kind === 'constraint').map((c) => c.title);
    ok(
      '“依赖”换成“新东西”，重复的合起来',
      L.filter((x) => /新.*(?:东西|组件)/.test(x)).length === 1 && !L.some((x) => /依赖/.test(x)),
      L.join('、'),
    );
  }
  {
    const s = agent(dir('tone'));
    await s.init();
    await s.call('board_open', {
      board: '修记账',
      me: '开发',
      goal: '导入金额与银行一致,并生成月报',
      why: '用户发现金额对不上',
      criteria: ['两个月的合计与银行一致'],
      constraints: [
        { title: '不安装新组件', why: '用户表示自己不会操作' },
        { title: '金额保留两位小数', why: '12.5 看起来像少写了一位' },
      ],
    });
    await s.call('board_decide', { title: '跨月重复的一笔只计一次', why: '你没有说明重复的怎么算,先按只算一次处理.' });
    const C = (await view((await board('修记账')).id)).cards,
      w = (k) => (C.find((c) => c.title.includes(k)) || {}).why;
    ok(
      '半角标点换成全角',
      C.some((c) => c.title === '导入金额与银行一致，并生成月报'),
      C.map((c) => c.title).join(' | '),
    );
    ok('约束的理由不转述用户不会什么', !w('新组件') && /少写了一位/.test(w('两位小数')), w('新组件'));
    ok(
      '“你没有说明”写成“需求中未说明”',
      w('跨月重复') === '需求中未说明重复的怎么算，先按只算一次处理。',
      w('跨月重复'),
    );
    const h = await s.call('board_tell', { kind: 'odd', text: '用户不熟悉报销规则，3 张发票已按最低档计入 320 元' });
    ok('说到用户本人的，请它改', /不评价用户/.test(h), h);
    await s.call('board_tell', { kind: 'late', text: '合同还缺一页，用户一直没有回复，顺延到周五' });
    const N = (await view((await board('修记账')).id)).tells.map((n) => n.text).join(' | ');
    ok('“一直没有回复”写成“尚未回复”', /合同还缺一页，尚未回复，顺延到周五/.test(N), N);
    s.end();
  }
  {
    const s = agent(dir('crit'));
    await s.init();
    await s.call('board_open', {
      board: '记账',
      me: '开发',
      goal: '金额与银行一致',
      why: '用户需在明天核对，用户在看板留言要求标出大额',
    });
    await s.call('board_open', {
      board: '记账',
      me: '开发',
      criteria: [{ description: '两个月的合计与银行一致' }, { description: '金额保留两位小数' }],
    });
    const g = async () => (await view((await board('记账')).id)).cards.find((c) => c.kind === 'goal');
    let x = await g();
    ok('标准写成了对象，取里头那句', x.crit === '两个月的合计与银行一致；金额保留两位小数', x.crit);
    ok('“用户需在明天”也换成“你”', x.body === '你需在明天核对，你在看板留言要求标出大额', x.body);
    await s.call('board_open', {
      board: '记账',
      me: '开发',
      criteria: ['两个月的合计与银行月结单一致', '金额保留两位小数'],
    });
    x = await g();
    ok('标准改了说法就更新', /银行月结单/.test(x.crit), x.crit);
    s.end();
  }
  {
    const s = agent(dir('leak'));
    await s.init();
    await s.call('board_open', {
      board: '对账',
      me: '开发',
      goal: '金额与银行一致',
      criteria: ['两个月的合计与银行一致'],
    });
    await s.call('board_result', {
      title: '对账结果',
      takeaway: '两个月的合计与银行一致',
      numbers: [{ name: '差额', value: '0 元' }],
      checked: '<arg_value>与月结单逐月比对</arg_value>',
      doubt: '缺少逐笔明细',
    });
    const c = (await view((await board('对账')).id)).cards.find((c) => c.kind === 'result');
    ok('漏进正文的工具记号摘掉', c.checked === '与月结单逐月比对', c.checked);
    s.end();
  }
  ok('目标的说法能改', /拿给你妈/.test((await view(b)).cards.find((c) => c.id === 'g1').body));
  {
    const c = agent(D);
    await c.init();
    ok(
      '同一件事换个说法，回到同一块',
      /已打开看板「理照片」/.test(
        await c.call('board_open', { board: '排照片', me: '文案', goal: '三年照片按日期排好' }),
      ),
    );
    ok(
      '另一件事先问',
      /已有看板/.test(await c.call('board_open', { board: '修登录', me: '开发', goal: '登录页手机上能用' })),
    );
    ok(
      '说明是新的就另开',
      /已新建看板「修登录」/.test(
        await c.call('board_open', {
          board: '修登录',
          me: '开发',
          goal: '登录页手机上能用',
          new_board: true,
          criteria: ['能登录'],
        }),
      ),
    );
    c.end();
  }
  {
    const s = path.join(D, 'sub');
    fs.mkdirSync(s);
    execFileSync('git', ['init', '-q'], { cwd: dir('repo') });
    const R = path.join(TMP, 'repo');
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'a'], {
      cwd: R,
    });
    execFileSync('git', ['worktree', 'add', '-q', path.join(TMP, 'copy')], { cwd: R, stdio: 'ignore' });
    const x = agent(R);
    await x.init();
    await x.call('board_open', { board: '写书', me: '甲', goal: '写完一章' });
    const y = agent(path.join(TMP, 'copy'));
    await y.init();
    ok('工作副本回到同一块', /已打开看板「写书」/.test(await y.call('board_open', { board: '写书', me: '乙' })));
    x.end();
    y.end();
  }
  /* 把关 */
  t = await a.call('board_plan', {
    tasks: [
      { title: '按日期分文件夹', short: '分文件夹', steps: ['读日期', '搬'], for: '随便挑一天都在对的文件夹里' },
      { title: '修改 exif.py 的 readDate()', short: '改代码' },
      { title: '第 1 批排好' },
      { title: '第 2 批排好' },
    ],
  });
  ok('代码样的标题当场提', /未阅读代码的读者无法理解/.test(t), t);
  ok('数字不同是两件', (await view(b)).cards.filter((c) => /批排好/.test(c.title)).length === 2);
  ok(
    '空话不收',
    /没有提供有效信息/.test(await a.call('board_update', { task: 't1', status: 'done', outcome: '已完成' })),
  );
  /* 缩小后的图标 */
  {
    const page = fs.readFileSync(path.join(path.dirname(path.dirname(SERVER)), 'web/icons.html'), 'utf8'),
      at = async (id) => (await view(b)).cards.find((c) => c.id === id).icon;
    ok('给 agent 的图标清单和页面的一致', JSON.stringify(ICONS) === JSON.stringify(CARD_ICONS.map((x) => x[0])));
    ok(
      '清单里的图标都有图',
      CARD_ICONS.every((x) => page.includes(`id="r-${x[1]}"`)),
    );
    await a.call('board_plan', { tasks: [{ id: 't1', icon: '日程' }] });
    ok('agent 能选图标', (await at('t1')) === 'Calendar', await at('t1'));
    await a.call('board_plan', { tasks: [{ id: 't1', icon: '恐龙' }] });
    ok('清单外的图标不收，原来的留着', (await at('t1')) === 'Calendar');
    await user(b, 'edit', { card: 't1', patch: { icon: 'Star', iconMine: true } });
    await a.call('board_plan', { tasks: [{ id: 't1', icon: '图片' }] });
    ok('用户换过的图标，agent 不再改', (await at('t1')) === 'Star', await at('t1'));
    ok(
      '待答复的问题显示问号，不被内容图标盖住',
      glanceOf({ kind: 'question', status: 'open', title: '费用', icon: 'Wallet' }, 'question').ic === 'HelpCircle',
    );
    ok('没填图标按标题匹配', glanceOf({ kind: 'plan', title: '修好账单导入' }, 'plan').ic === 'Bug');
  }
  await a.call('board_update', { task: 't1', status: 'doing', step: '读日期', note: '读了 300 张' });
  t = await a.call('board_update', { task: 't1', status: 'done', outcome: '300 张都分好了' });
  ok('第一件做完问有没有替他拿主意', /board_decide/.test(t), t);
  t = await a.call('board_update', { task: 't1', status: 'doing', step: '再查没日期的' });
  ok('做完的能重新打开', /已重新打开/.test(t), t);
  await a.call('board_update', { task: 't1', status: 'done', outcome: '312 张都分好了' });
  await a.call('board_update', { task: 't1', outcome: '320 张都分好了' });
  ok('做完那句能改', (await view(b)).cards.find((c) => c.id === 't1').doneLine === '320 张都分好了');
  t = await a.call('board_result', {
    task: 't2',
    title: '排照片的结果',
    takeaway: '全都排好了，占的地方少了三分之一',
    numbers: [{ name: '占地方', value: '40 GB（省了不少）', before: '90 GB' }],
  });
  ok('差得多先让它去查', /请先核实/.test(t), t);
  {
    const r = (await view(b)).cards.find((c) => c.kind === 'result');
    ok(
      '括号里的话挪到说明',
      r.metrics[0].v === '40 GB' && /省了不少/.test(r.metrics[0].note),
      JSON.stringify(r.metrics),
    );
  }
  await a.call('board_result', {
    task: 't2',
    title: '排照片的结果',
    takeaway: '全都排好了，占的地方少了三分之一',
    checked: '抽了 50 张对过',
    doubt: '转发来的没日期',
    text: '照片理好了，周五见。',
    meets: ['随便挑一天都在对的文件夹里'],
    files: ['src/a.py'],
  });
  {
    const v = await view(b),
      R1 = v.cards.filter((c) => c.kind === 'result' && c.title === '排照片的结果');
    ok('同名再交就是换一版', R1.length === 1 && R1[0].rev === 2, R1.length);
    ok('原文、核对、存疑、标准都在', R1[0].out && R1[0].checked && R1[0].doubt && R1[0].meets.length === 1);
    ok('代码文件进细节', !R1[0].files && /src\/a\.py/.test(R1[0].detail));
  }
  ok(
    '要的是报告却没说在哪看',
    /何处查看/.test(
      await a.call('board_result', {
        task: 't4',
        title: '照片月报',
        takeaway: '11 月拍了 320 张',
        numbers: [{ name: '张数', value: '320 张' }],
        checked: '数过',
        doubt: '没有',
      }),
    ),
  );
  {
    await user(b, 'rule', { title: '发给妈妈的话不超过 30 个字' });
    const long = '妈，三年的照片全都排好啦，按日期放的，重复的我都删掉了，一共 8,214 张，周五带给你看。',
      more = { task: 't4', title: '给妈妈的话', takeaway: '写好了，周五能发', checked: '念过', doubt: '没有' };
    t = await a.call('board_result', { ...more, text: long });
    ok('他限了字数，看板自己数', /原文含标点共 \d+ 个字，用户要求为「发给妈妈的话不超过 30 个字」/.test(t), t);
    ok(
      '换一版时结论写成“改了什么”，要提',
      /写的是“修改内容”/.test(
        await a.call('board_result', {
          ...more,
          takeaway: '已删到 30 字以内，可以直接复制',
          text: '妈，照片都排好啦，周五带给你看。',
        }),
      ),
    );
    ok(
      '没超就不提',
      !/含标点共/.test(await a.call('board_result', { ...more, text: '妈，照片都排好啦，周五带给你看。' })),
    );
  }
  {
    const d = new Date(),
      mo = d.getMonth() + 1,
      left = new Date(d.getFullYear(), mo, 0).getDate() - d.getDate(),
      r = { task: 't4', title: '月份对比', takeaway: `${mo} 月比上个月少了 39%`, checked: '数过', doubt: '没有' };
    if (left > 1) {
      ok('这个月没过完就跟整月比，要提', /尚未结束/.test(await a.call('board_result', r)));
      ok(
        '按每天平均算的不提',
        !/尚未结束/.test(await a.call('board_result', { ...r, takeaway: `${mo} 月日均比上个月少了 8%` })),
      );
    }
  }
  {
    t = await a.call('board_result', {
      task: 't4',
      title: '张数',
      takeaway: '一共 320 张',
      numbers: [{ name: '张数', value: '320 张' }],
      checked: '数过',
      doubt: '没有',
    });
    const r = (await view(b)).cards.find((c) => c.title === '张数');
    ok('存疑写“没有”等于没写', !r.doubt && r.checked && /请补充 doubt/.test(t), t);
  }
  await a.call('board_decide', { title: '微信转发的也算', from_user: true, why: '用户说的' });
  ok('他在对话里定的算他的', (await view(b)).cards.find((c) => c.title === '微信转发的也算').owner === 'user');
  {
    const v = await view(b),
      d = v.cards.find((c) => c.title === '微信转发的也算');
    await api('/api/emit', {
      b,
      at: 0,
      events: [{ type: 'update', by: 'user', t: Date.now(), id: d.id, op: 'heard', patch: { owner: d.by } }],
    });
    ok('他说没说过，就退回给它', /并非其决定/.test(await a.peek('work')));
    await a.call('board_update', { task: 't4', note: '知道了' });
  }
  ok(
    '推荐和选项缺了要补',
    /需提供 2 至 4 个选项/.test(await a.call('board_ask', { question: '留哪张？', short: '留哪张', background: 'x' })),
  );
  /* 他说的话：附一句、拦一下、暂停真的停 */
  await a.call('board_update', { task: 't3', status: 'doing' });
  await user(b, 'say', { card: 't3', text: '先做 2025 年的' });
  t = await a.peek('work');
  ok('干活中途附一句', /^附：[\s\S]*先做 2025 年的/.test(t), t);
  ok('附过先放行', (await a.peek('pre')) === '');
  t = await a.call('board_update', { task: 't3', note: '在做' });
  ok('没回过的下次再带一遍', /先做 2025 年的/.test(t) && /附带过一次/.test(t), t);
  await user(b, 'say', { card: 't3', text: '截图不要' });
  await a.peek('work');
  const th = (await view(b)).threads.find((x) => x.msgs.some((m) => m.text === '截图不要'));
  await a.call('board_reply', { to: th.id, text: '好，截图跳过' });
  await user(b, 'say', { card: 't3', text: '视频也不要' });
  await a.peek('work');
  ok(
    '看得见附话的，不拦',
    (await a.peek('work'), await a.peek('work'), await a.peek('work'), await a.peek('pre')) === '',
  );
  await a.call('board_reply', { to: 't3', text: '视频也跳过' });
  {
    const n = (await view(b)).threads.length;
    await a.call('board_reply', { to: 't3', text: '视频也都跳过了' });
    const v = await view(b),
      l = v.threads.find((x) => x.msgs.some((m) => m.text === '视频也不要'));
    ok(
      '紧接着再回一次就是改',
      v.threads.length === n && l.msgs.length === 2 && l.msgs[1].text === '视频也都跳过了',
      JSON.stringify(v.threads.map((x) => x.msgs.map((m) => m.by.slice(0, 4) + ':' + m.text + '@' + (m.at % 1e5)))),
    );
  }
  await user(b, 'pause', { card: 't3' });
  ok('点暂停，下一步就拦住', /暂停了/.test(await a.peek('pre')));
  ok('一直停着', /已暂停/.test(await a.peek('pre')));
  ok('停着的不让报进度', /已暂停/.test(await a.call('board_update', { task: 't3', step: 'x' })));
  await user(b, 'resume', { card: 't3' });
  ok('点继续就放行', (await a.peek('pre')) === '' && /可以继续执行/.test(await a.peek('work')));
  await a.peek('stop', { again: 'false' });
  t = await a.peek('stop', { again: 'false' });
  ok('没收好不让走', /仍标为进行中/.test(t), t);
  ok('同样的话只拦一次', (await a.peek('stop', { again: 'false' })) === '');
  await user(b, 'rule', { title: '不放同事的照片' });
  ok('收工时他又加了要求，还是拦', /不放同事的照片/.test(await a.peek('stop', { again: 'true' })));
  ok('压缩过上下文，整页再给一遍', /理照片|三年的照片/.test(await a.peek('back', { source: 'compact' })));
  {
    const c = agent(D);
    await c.init();
    await c.call('board_open', { board: '理照片', me: '文案' });
    await c.call('board_plan', { tasks: [{ title: '写说明' }] });
    await user(b, 'say', { card: (await view(b)).cards.find((x) => x.title === '写说明').id, text: '短一点' });
    await c.peek('work');
    ok('刚附完不急着拦', (await c.peek('pre')) === '');
    for (let i = 0; i < 3; i++) await c.peek('work');
    ok('附了几步还没反应，就拦一下', /短一点/.test(await c.peek('pre')));
    ok('拦过就算送到', (await c.peek('pre')) === '');
    await c.call('board_plan', { tasks: [{ title: '印出来' }] });
    t = await c.call('board_update', { task: '写说明', status: 'doing', note: '说明写完了，在排版' });
    ok('说写完了，后面还挂着没开始的，就点出来', /未开始的任务：「印出来」/.test(t), t);
    ok('没说完的不提', !/未开始的任务/.test(await c.call('board_update', { task: '写说明', note: '写到第二段' })));
    {
      const e = agent(dir('num'));
      await e.init();
      await e.call('board_open', {
        board: '分得准',
        me: '开发',
        goal: '照片分得准',
        criteria: ['80 张里至少分对 95%'],
      });
      await e.call('board_plan', { tasks: [{ title: '调分法' }] });
      const say = (n) => e.call('board_update', { task: 't1', status: 'doing', note: n });
      ok('没到标准不催', !/已达到标准/.test(await say('原来 97%，这版掉到 90%')));
      ok(
        '够标准了，先交一版',
        /已达到标准。请先用 board_result/.test(await say('多跑几遍在 95%–97.5%，再压一压波动')) &&
          /已达到标准/.test(await say('分对 77/80')),
      );
      ok('刚说完不拦', (await e.peek('pre')) === '');
      await wait(1300);
      ok(
        '过一阵还没交，拦一次',
        /已达到标准，但用户在看板上尚未看到任何结果/.test(await e.peek('pre')) && (await e.peek('pre')) === '',
      );
      await e.call('board_result', {
        title: '分法',
        takeaway: '80 张分对 77 张',
        checked: '数过',
        doubt: '没有',
        finished: false,
      });
      ok('交过就不再说', !/已达到标准/.test(await say('分对 78/80')));
      e.end();
    }
    /* agent 之间 */
    await c.call('board_reply', { to: '开发', text: '照片放哪？' });
    ok('找别的 agent，马上带到', /文案联系你：“照片放哪？”/.test(await a.peek('work')));
    const w = c.call('board_wait', { minutes: 1 });
    await wait(200);
    const T0 = Date.now();
    await a.call('board_reply', { to: '文案', text: '用户定了放桌面上' });
    ok('等着的一回话就醒，“用户”不改成“你”', /开发回复你：“用户定了放桌面上”/.test(await w) && Date.now() - T0 < 4000);
    ok('没这个人就说没有', /不存在编号或称呼/.test(await c.call('board_reply', { to: '设计', text: 'x' })));
    c.end();
    await wait(300);
    ok(
      '人走了，同名结果由接手的出下一版',
      (
        await (async () => {
          const e = agent(D);
          await e.init();
          await e.call('board_open', { board: '理照片', me: '接手' });
          a.end();
          await wait(400);
          await e.call('board_result', {
            title: '排照片的结果',
            takeaway: '又补了 20 张，一共 340 张',
            checked: '数过',
            doubt: '没有',
          });
          const R1 = (await view(b)).cards.filter((c) => c.kind === 'result' && c.title === '排照片的结果');
          e.end();
          return R1;
        })()
      ).length === 1,
    );
  }
  /* 服务重启，各回各位 */
  {
    const e = agent(D);
    await e.init();
    await e.call('board_open', { board: '理照片', me: '开发' });
    await J('/api/quit', {}).catch(() => {});
    await wait(500);
    srv = await serve();
    t = await e.call('board_update', { task: 't3', note: '重启后接着' });
    ok('服务重启后还在原位', !/尚未启动/.test(t), t);
    ok('重启不误报没动静', (await e.peek('work')) === '');
    e.end();
  }
  /* 便签里的图片和文件 */
  {
    const M = dir('media'),
      x = agent(M);
    await x.init();
    await x.call('board_open', { board: '海报', me: '设计', goal: '做一张活动海报', criteria: ['能看清时间地点'] });
    const pb = (await board('海报')).id,
      png = (n) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('图' + n)]),
      K = encodeURIComponent(key()),
      up = (body, name, o = {}) =>
        fetch(
          `${U}/api/media?b=${o.b || pb}&name=${encodeURIComponent(name)}&type=${encodeURIComponent(o.type || '')}`,
          { method: 'POST', headers: { 'X-Board-Key': key(), ...(o.h || {}) }, body },
        ),
      at = (f, o = {}) =>
        fetch(`${U}/api/media?b=${o.b || pb}&f=${encodeURIComponent(f)}${o.k === '' ? '' : `&k=${K}`}`, {
          headers: o.h || {},
          method: o.m || 'GET',
        }),
      where = path.join(TMP, 'home/media', pb),
      left = (d) => (fs.existsSync(d) ? fs.readdirSync(d) : []);
    const one = png(1),
      r1 = await (await up(one, '截图.PNG', { type: 'image/png' })).json(),
      r2 = await (await up(one, '又贴一次.png')).json();
    ok(
      '传上去，名字是指纹',
      /^[0-9a-f]{24}\.png$/.test(r1.f) && fs.readFileSync(path.join(where, r1.f)).equals(one),
      JSON.stringify(r1),
    );
    ok('同一张图只存一份', r2.f === r1.f && left(where).length === 1, left(where).join());
    const g1 = await at(r1.f),
      h1 = g1.headers;
    ok(
      '钥匙放在地址里也能取',
      g1.status === 200 &&
        Buffer.from(await g1.arrayBuffer()).equals(one) &&
        h1.get('content-type') === 'image/png' &&
        h1.get('x-content-type-options') === 'nosniff',
    );
    ok(
      '取过的不用再取',
      /immutable/.test(h1.get('cache-control')) &&
        (await at(r1.f, { h: { 'If-None-Match': h1.get('etag') } })).status === 304,
    );
    const big1 = crypto.randomBytes(5000),
      v = (await (await up(big1, '录像.mp4', { type: 'video/mp4' })).json()).f,
      c1 = await at(v, { h: { Range: 'bytes=100-199' } }),
      c2 = await at(v, { h: { Range: 'bytes=-50' } }),
      c3 = await at(v, { h: { Range: 'bytes=4990-' } }),
      buf = async (r) => Buffer.from(await r.arrayBuffer());
    ok(
      '视频能拖进度：只取一段',
      c1.status === 206 &&
        c1.headers.get('content-range') === 'bytes 100-199/5000' &&
        (await buf(c1)).equals(big1.subarray(100, 200)) &&
        (await buf(c2)).equals(big1.subarray(4950)) &&
        (await buf(c3)).equals(big1.subarray(4990)) &&
        (await at(v, { h: { Range: 'bytes=9000-' } })).status === 416 &&
        (await at(v, { m: 'HEAD' })).headers.get('content-length') === '5000',
    );
    ok(
      '没钥匙存不了也取不了',
      (await at(r1.f, { k: '' })).status === 401 &&
        (await fetch(`${U}/api/media?b=${pb}&name=a.png`, { method: 'POST', body: one })).status === 401 &&
        (await fetch(`${U}/api/media?b=${pb}&name=a.png&k=${K}`, { method: 'POST', body: one })).status === 401 &&
        (await up(one, 'a.png', { h: { Origin: 'https://evil.example' } })).status === 403,
    );
    ok(
      '跑不到别的文件夹去',
      (
        await Promise.all(
          ['../../index.json', '..%2f..%2fdaemon.json', '/etc/hosts', '.', '', r1.f + '/..', '.up-1'].map((f) => at(f)),
        )
      ).every((r) => r.status === 404) &&
        (await at(r1.f, { b: '..' })).status === 200 &&
        (await up(one, 'a.png', { b: '..%2f..' })).status === 400,
    );
    const s1 = await at(
        (await (await up('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', '图标.svg')).json())
          .f,
      ),
      s2 = await at((await (await up('<script>alert(1)</script>', '页.html')).json()).f),
      s3f = (await (await up('x', '工具.app')).json()).f,
      s3 = await at(s3f);
    ok(
      'SVG、网页跑不了脚本，不认识的只能下载',
      s1.headers.get('content-type') === 'image/svg+xml' &&
        /default-src 'none'.*sandbox/.test(s1.headers.get('content-security-policy')) &&
        /^text\/plain/.test(s2.headers.get('content-type')) &&
        s3.headers.get('content-disposition') === 'attachment',
      [s1, s2, s3].map((r) => r.headers.get('content-type')).join(),
    );
    const half = (o) =>
      new Promise((res) => {
        const q = http.request(
          `${U}/api/media?b=${pb}&name=a.bin`,
          { method: 'POST', headers: { 'X-Board-Key': key(), 'Content-Length': o.n } },
          (r) => {
            r.resume();
            res(r.statusCode);
          },
        );
        q.on('error', () => res(0));
        q.write('只有一点');
        if (o.cut) setTimeout(() => q.destroy(), 80);
      });
    const n0 = left(where).length;
    ok('太大的先挡住', (await half({ n: 3e8 })) === 413);
    await half({ n: 9999, cut: 1 });
    await wait(200);
    ok(
      '断在半路不留残件',
      left(where).length === n0 && !left(where).some((f) => f.startsWith('.up-')),
      left(where).join(),
    );
    ok('空文件不收', (await up('', 'a.txt')).status === 400);
    ok(
      '只开文稿和图，别的不替他打开',
      (await api('/api/open', { b: pb, f: s3f, how: 'open' })).status === 403 &&
        (await api('/api/open', { b: pb, f: '../index.json', how: 'show' })).status === 404,
    );
    /* agent 看得到 */
    const m1 = {
        id: 'm1',
        t: 'image',
        name: '截图.png',
        type: 'image/png',
        size: one.length,
        w: 1200,
        h: 800,
        src: 'srv:' + r1.f,
      },
      pdf = (await (await up('%PDF-1.4', '合同.pdf')).json()).f,
      look = async (cards) => (await x.req('tools/call', { name: 'board_read', arguments: { cards } })).result.content;
    const n1 = await user(pb, 'note', {
      text: '**版式**照这个来',
      media: [m1, { id: 'm2', t: 'file', name: '合同.pdf', src: 'srv:' + pdf }],
    });
    await x.call('board_plan', { tasks: [{ title: '排版', short: '排版', steps: ['画'] }] }).then((r) => {
      t = r;
    });
    ok(
      '便签带了图，告诉它有几张、在哪、怎么看',
      /新增便签「[^」]*版式[^」]*」/.test(t) &&
        /附有 1 张图片、1 个文件/.test(t) &&
        t.includes(path.join(where, r1.f)) &&
        t.includes(`board_read（cards: ["${n1}"]）`),
      t,
    );
    let L = await look([n1]);
    const pic = L.filter((c) => c.type === 'image');
    ok(
      'board_read 直接把图给它看',
      pic.length === 1 &&
        Buffer.from(pic[0].data, 'base64').equals(one) &&
        pic[0].mimeType === 'image/png' &&
        /截图\.png/.test(L[1].text) &&
        /附件：[\s\S]*1200×800/.test(L[0].text) &&
        L[0].text.includes(path.join(where, pdf)),
      JSON.stringify(L).slice(0, 500),
    );
    const many = await Promise.all(
        [1, 2, 3, 4, 5, 6].map(async (i) => ({
          id: 'k' + i,
          t: 'image',
          name: `第${i}张.png`,
          src: 'srv:' + (await (await up(png(i + 10), `${i}.png`)).json()).f,
        })),
      ),
      fat = (await (await up(Buffer.alloc(1.6e6, 7), '大图.png')).json()).f,
      small = (await (await up(png(99), '小图.png')).json()).f,
      n2 = await user(pb, 'note', { text: '', media: many }),
      n3 = await user(pb, 'note', {
        text: '大图',
        media: [{ id: 'f1', t: 'image', name: '大图.png', src: 'srv:' + fat, pre: 'srv:' + small }],
      }),
      n4 = await user(pb, 'note', {
        text: '没有预览',
        media: [{ id: 'f2', t: 'image', name: '大图.png', src: 'srv:' + fat }],
      });
    t = await x.call('board_update', { task: 't1', status: 'doing' });
    ok('只贴了图、没写字的便签也说得清', /新增便签「6 张图片」/.test(t), t);
    L = await look([n2]);
    ok(
      '一次最多四张，其余说在哪',
      L.filter((c) => c.type === 'image').length === 4 && /另有 2 张图片未附上/.test(L[0].text),
      L[0].text,
    );
    L = await look([n3]);
    ok('大图给它看预览', Buffer.from(L.find((c) => c.type === 'image').data, 'base64').equals(png(99)));
    L = await look([n4]);
    ok(
      '太大又没有预览的，只说在哪',
      !L.some((c) => c.type === 'image') && L[0].text.includes(path.join(where, fat)),
      L[0].text,
    );
    const ev = (e) => api('/api/emit', { b: pb, at: 0, events: [{ by: 'user', t: Date.now(), ...e }] }),
      more = async () => x.call('board_update', { task: 't1', note: '画到 ' + Math.random().toString(36).slice(2, 6) });
    await more();
    await ev({ type: 'move', id: n1, x: 900, y: 40, w: 420, z: Date.now() });
    await ev({ type: 'edit', id: n1, patch: { tone: 'blue' }, before: { tone: null } });
    t = await more();
    ok('便签只是挪位置、换大小、换颜色，不去打扰', !/便签|用户/.test(t), t);
    await ev({ type: 'edit', id: n1, patch: { media: [m1, { ...many[0], id: 'z1' }] }, before: {} });
    t = await more();
    ok('便签添了图、去掉了文件，说得清', /修改了便签[^\n]*新增 1 张图片：“第1张\.png”[^\n]*移除 1 个文件/.test(t), t);
    await ev({ type: 'edit', id: n1, patch: { text: '改用横版' }, before: { text: '**版式**照这个来' } });
    t = await more();
    ok('便签改了字也告诉它', /修改了便签[^\n]*改用横版/.test(t), t);
    const y = agent(M);
    await y.init();
    t = await y.call('board_open', { board: '海报', me: '文案' });
    ok(
      '刚打开看板，就知道哪几张带图',
      /附有图片或文件的卡片[\s\S]*6 张图片[\s\S]*board_read/.test(t) === false &&
        (await x.call('board_open', { board: '海报', me: '设计' })).includes('## 附有图片或文件的卡片'),
      t,
    );
    await y.call('board_plan', { tasks: [{ title: '写标语' }] });
    const yid = (await view(pb)).lanes.find((l) => l.name === '文案').id;
    await user(pb, 'move', { card: n1, x: 10, y: 900, lane: yid });
    t = await y.call('board_update', { task: '写标语', status: 'doing' });
    ok('便签挪到另一个 agent 旁边，算它的新便签', /新增便签[^\n]*改用横版[^\n]*附有 2 张图片/.test(t), t);
    ok('读过就记为已读', (await view(pb)).cards.find((c) => c.id === n1).ack.by.includes(yid));
    await ev({
      type: 'edit',
      id: n2,
      patch: { kind: 'plan', title: '照图排六版', text: '', status: 'todo' },
      before: {},
    });
    await ev({ type: 'relane', id: n2, lane: yid });
    t = await y.peek('work');
    ok('带图的便签转成任务，图跟着走', /向你分配了一项任务[^\n]*照图排六版[^\n]*附有 6 张图片/.test(t), t);
    y.end();
    /* 新便签送得到：等着的叫醒，干活中途附一句，收工前没读过的提一次；只是挪位置都不算 */
    {
      await x.peek('work');
      await more();
      const n5 = await user(pb, 'note', { text: '背景用浅色', media: [m1] });
      t = await x.peek('work');
      ok('干活中途贴了便签，附一句', /^附：[\s\S]*新增便签[^\n]*背景用浅色[^\n]*附有 1 张图片/.test(t), t);
      ok('便签不拦它的下一步', (await x.peek('pre')) === '' && (await x.peek('work')) === '');
      await more();
      await user(pb, 'move', { card: n5, x: 5, y: 5, w: 300 });
      ok('挪一下不附', (await x.peek('work')) === '');
      await x.call('board_ask', {
        question: '用哪种纸？',
        short: '用纸',
        background: '两种都行',
        options: [
          { label: '铜版纸', detail: '亮' },
          { label: '哑粉纸', detail: '不反光', recommended: true },
        ],
      });
      const T0 = Date.now(),
        w2 = x.call('board_wait', { minutes: 1 });
      await wait(200);
      await user(pb, 'move', { card: n5, x: 50, y: 50 });
      await wait(1900);
      await user(pb, 'note', { text: '照片贴在这里', media: [m1] });
      t = await w2;
      ok(
        '等着的时候贴便签，马上叫醒',
        /用户更新了便签[\s\S]*照片贴在这里/.test(t) && Date.now() - T0 > 3500 && Date.now() - T0 < 9e3,
        t,
      );
      await user(pb, 'note', { text: '最后补一句' });
      t = await x.peek('stop', { again: 'false' });
      ok(
        '收工前还没读的便签，提一次',
        /请暂缓结束[\s\S]*最后补一句/.test(t) && !/最后补一句/.test(await x.peek('stop', { again: 'true' })),
        t,
      );
      const n6 = await user(pb, 'note', { text: '开工前写好的' });
      await x.call('board_open', { board: '海报', me: '设计' });
      ok(
        '开工时就写着的便签，也记为已读',
        ((await view(pb)).cards.find((c) => c.id === n6).ack || { by: [] }).by.length === 1,
      );
    }
    /* 搬家、重启、收拾 */
    ok('便签搬到别的看板，图还取得到', (await at(r1.f, { b: b })).status === 200);
    x.end();
    await wait(100);
    await J('/api/quit', {}).catch(() => {});
    await wait(500);
    const H0 = path.join(TMP, 'home'),
      old = (Date.now() - 40 * 864e5) / 1000,
      orphan = 'a'.repeat(24) + '.png',
      gone = 'b'.repeat(24) + '.png';
    fs.writeFileSync(path.join(where, orphan), 'x');
    fs.writeFileSync(path.join(where, '.up-half'), 'x');
    fs.utimesSync(path.join(where, '.up-half'), Date.now() / 1000 - 5, Date.now() / 1000 - 5);
    fs.mkdirSync(path.join(H0, 'media/bgone'));
    for (const f of [gone, r1.f]) fs.writeFileSync(path.join(H0, 'media/bgone', f), 'x');
    for (const f of [orphan, r1.f, fat]) fs.utimesSync(path.join(where, f), old, old);
    for (const f of [gone, r1.f]) fs.utimesSync(path.join(H0, 'media/bgone', f), old, old);
    {
      const ix = JSON.parse(fs.readFileSync(path.join(H0, 'index.json'), 'utf8'));
      ix.boards.bgone = { id: 'bgone', name: '删掉的', agents: [], gone: Date.now() - 31 * 864e5 };
      fs.writeFileSync(path.join(H0, 'index.json'), JSON.stringify(ix));
      fs.writeFileSync(
        path.join(H0, 'boards/bgone.jsonl'),
        JSON.stringify({
          type: 'place',
          by: 'user',
          i: 0,
          t: 1,
          card: {
            id: 'u1',
            kind: 'note',
            free: true,
            x: 0,
            y: 0,
            text: '',
            media: [{ id: 'm', t: 'image', src: 'srv:' + gone }],
          },
        }) + '\n',
      );
    }
    /* 旧存档：真跑出来的一份，照原样放进去 */
    {
      const R0 = JSON.parse(fs.readFileSync(path.join(path.dirname(path.dirname(SERVER)), 'demo/real.json'), 'utf8')),
        [rid, r] = Object.entries(R0)[0],
        ix = JSON.parse(fs.readFileSync(path.join(H0, 'index.json'), 'utf8'));
      ix.boards.bold = { id: 'bold', name: '旧存档', agents: r.agents };
      ix.projects[0].boards.push('bold');
      fs.writeFileSync(path.join(H0, 'index.json'), JSON.stringify(ix));
      fs.writeFileSync(
        path.join(H0, 'boards/bold.jsonl'),
        r.log.map((e, i) => JSON.stringify({ ...e, i })).join('\n') + '\n',
      );
      srv = await serve();
      const V0 = await view('bold');
      ok(
        '旧存档照常读',
        V0.cards.length > 3 && V0.cards.some((c) => c.kind === 'result') && V0.summary.length > 200,
        V0.cards.length,
      );
    }
    ok('服务重启，图还在', (await at(r1.f)).status === 200);
    for (let i = 0; i < 60 && fs.existsSync(path.join(where, orphan)); i++) await wait(100);
    ok(
      '没人用的、删掉满一个月的看板里的清掉，还在用的不动',
      !fs.existsSync(path.join(where, orphan)) &&
        !fs.existsSync(path.join(H0, 'media/bgone', gone)) &&
        fs.existsSync(path.join(where, r1.f)) &&
        fs.existsSync(path.join(where, fat)),
      left(where).join(),
    );
    ok('服务停下时传到一半的，下次开了就清掉', !fs.existsSync(path.join(where, '.up-half')));
  }
  /* 没有新内容就不去吵页面：页面每收到一条都要重画 */
  {
    const x = agent(dir('calm'));
    await x.init();
    await x.call('board_open', { board: '安静', me: '开发', goal: '少刷新', criteria: ['没变化就不推'] });
    await x.call('board_plan', { tasks: [{ title: '第一件', steps: ['看', '改'] }] });
    await wait(250);
    const got = [],
      ctl = new AbortController();
    fetch(`${U}/api/stream?id=t1&k=${encodeURIComponent(key())}`, { signal: ctl.signal })
      .then(async (r) => {
        let s = '';
        for await (const d of r.body) {
          s += Buffer.from(d).toString('utf8');
          let i;
          while ((i = s.indexOf('\n\n')) >= 0) {
            const l = s.slice(0, i);
            s = s.slice(i + 2);
            if (l.startsWith('data: ')) got.push(JSON.parse(l.slice(6)));
          }
        }
      })
      .catch(() => {});
    await wait(200);
    ok(
      '刚连上就有条数和谁在线',
      got[0] && got[0].t === 'hi' && got[0].n[(await board('安静')).id] > 1 && got[0].on,
      JSON.stringify(got[0]).slice(0, 200),
    );
    for (let i = 0; i < 3; i++) await x.call('board_open', { board: '安静', me: '开发' });
    await wait(300);
    ok('反复打开看板，名单没变就不推', got.length === 1, got.map((m) => m.t).join());
    for (let i = 0; i < 3; i++)
      await x.call('board_update', { task: 't1', status: 'doing', step: '看', note: '看到第 3 页' });
    await wait(100);
    const ev = got.filter((m) => m.t === 'ev');
    ok(
      '一模一样的进度只记一次',
      ev.length === 1 && ev[0].e.patch.metric === '看到第 3 页',
      ev.map((m) => JSON.stringify(m.e.patch)).join(),
    );
    await x.call('board_update', { task: 't1', note: '看到第 4 页' });
    await wait(100);
    {
      const e = got.filter((m) => m.t === 'ev').pop().e;
      ok(
        '只带上变了的那几项',
        e.patch.metric === '看到第 4 页' && !('steps' in e.patch) && !('status' in e.patch),
        JSON.stringify(e.patch),
      );
    }
    const y = agent(dir('calm'));
    await y.init();
    await y.call('board_open', { board: '安静', me: '页面' });
    await wait(400);
    ok('来了新 agent 照样推', got.some((m) => m.t === 'index') && got.some((m) => m.t === 'on'));
    ctl.abort();
    y.end();
    x.end();
  }
  /* 门 */
  const st = async (p, o) => (await fetch(U + p, o)).status;
  ok(
    '没钥匙进不来',
    (await st('/api/state')) === 401 && (await st('/agent/call', { method: 'POST', body: '{}' })) === 401,
  );
  ok(
    '别的网站进不来',
    (await api('/api/state', null, { Origin: 'https://evil.example' })).status === 403 &&
      (await api('/api/state', null, { Origin: 'null' })).status === 403,
  );
  await api('/api/emit', { b, at: 0, events: [{ type: 'tell', by: 'a1', id: 'n99', k: 'odd', text: '假的' }] });
  ok('页面冒充不了 agent', !(await view(b)).tells.some((n) => n.text === '假的'));
  /* 网页的样式在别的文件里，预览也要带上；项目外面的不取 */
  {
    const D2 = dir('web');
    fs.writeFileSync(path.join(TMP, 'out.css'), 'b{color:red}');
    fs.writeFileSync(path.join(D2, 'a.css'), 'h1{color:teal}');
    fs.writeFileSync(
      path.join(D2, 'p.html'),
      '<link rel="stylesheet" href="/a.css?v=1"><link rel=stylesheet href="../out.css"><link rel="stylesheet" href="https://x.test/b.css"><h1>页</h1>',
    );
    const e = agent(D2);
    await e.init();
    await e.call('board_open', { board: '网页', me: '前端', goal: '做一页', criteria: ['能看'] });
    await e.call('board_result', {
      title: '网页',
      takeaway: '一页做好了，能打开看',
      files: ['p.html'],
      checked: '看过',
      doubt: '没有',
    });
    const w1 = await board('网页'),
      r = (await view(w1.id)).cards.find((c) => c.kind === 'result'),
      h = await (await api(`/api/file?b=${w1.id}&c=${r.id}&i=0`)).text();
    ok(
      '网页预览带上样式',
      /<style>h1\{color:teal\}<\/style>/.test(h) && !/color:red/.test(h) && /x\.test\/b\.css/.test(h),
      h.slice(0, 200),
    );
    e.end();
  }
  /* 600 件活也快 */
  {
    const x = agent(dir('big'));
    await x.init();
    await x.call('board_open', { board: '大活', me: '开发', goal: '理完', criteria: ['都对'] });
    for (let i = 0; i < 300; i++) {
      await x.call('board_update', { task: `第 ${i} 批排好`, status: 'doing' });
      await x.call('board_update', { task: `第 ${i} 批排好`, status: 'done', outcome: `${i} 张都对了` });
    }
    const T0 = performance.now();
    for (let i = 0; i < 50; i++) await x.peek('pre');
    const ms = (performance.now() - T0) / 50;
    ok('300 件活，钩子一次不到 5 毫秒', ms < 5, ms.toFixed(1));
    t = await x.call('board_open', { board: '大活', me: '开发' });
    ok('开工读到的不会越来越长', t.length < 3000, t.length);
    x.end();
  }
  /* 安装、magpie 与钩子 */
  {
    const { install } = await import('../install.mjs');
    const { hooksFor } = await import('../board.mjs');
    const H = path.join(TMP, 'fake-home');
    fs.mkdirSync(path.join(H, '.claude'), { recursive: true });
    fs.mkdirSync(path.join(H, '.codex'), { recursive: true });
    const ccFile = path.join(H, '.claude', 'settings.json'),
      cxFile = path.join(H, '.codex', 'hooks.json');
    const origCC = { permissions: { deny: ['Artifact'] } },
      origCX = { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] } };
    fs.writeFileSync(ccFile, JSON.stringify(origCC, null, 2) + '\n');
    fs.writeFileSync(cxFile, JSON.stringify(origCX, null, 2) + '\n');
    const calls = [],
      fakeRun = (cmd, args) => {
        calls.push([cmd, ...args]);
        return { ok: true, out: '', missing: false };
      },
      logs = [];
    install('magpie', {
      script: SERVER,
      hooksFor,
      extra: ['claude,codex,opencode'],
      homedir: H,
      env: {},
      node: '/opt/homebrew/bin/node',
      run: fakeRun,
      say: (s) => logs.push(s),
    });
    ok(
      'install magpie 正确调用 --local、direct 与指定 agent',
      calls.some(
        (c) =>
          c[0] === 'magpie' &&
          c.includes('add') &&
          c.includes('--local') &&
          c.includes('call-timeout=120') &&
          c.includes('agents=claude,codex,opencode'),
      ) && calls.some((c) => c.join(' ') === 'magpie library mcp router board direct'),
      JSON.stringify(calls),
    );
    const ccAfter = JSON.parse(fs.readFileSync(ccFile, 'utf8')),
      cxAfter = JSON.parse(fs.readFileSync(cxFile, 'utf8'));
    ok(
      'install magpie 同步写入 Claude 与 Codex 钩子并保留原有配置',
      ccAfter.permissions.deny[0] === 'Artifact' &&
        JSON.stringify(ccAfter.hooks).includes('"board_peek"') &&
        cxAfter.hooks.SessionStart.length === 2 &&
        JSON.stringify(cxAfter.hooks).includes('echo hi') &&
        JSON.stringify(cxAfter.hooks).includes('"board_peek"'),
    );
    calls.length = 0;
    install('magpie', {
      script: SERVER,
      hooksFor,
      off: true,
      homedir: H,
      env: {},
      node: '/opt/homebrew/bin/node',
      run: fakeRun,
      say: () => {},
    });
    ok(
      'uninstall magpie 清理 MCP、钩子与无变化备份',
      calls.some((c) => c.join(' ') === 'magpie library mcp rm board') &&
        JSON.stringify(JSON.parse(fs.readFileSync(ccFile, 'utf8'))) === JSON.stringify(origCC) &&
        JSON.stringify(JSON.parse(fs.readFileSync(cxFile, 'utf8'))) === JSON.stringify(origCX) &&
        !fs.existsSync(ccFile + '.安装看板前备份') &&
        !fs.existsSync(cxFile + '.安装看板前备份'),
    );
    calls.length = 0;
    install('claude', {
      script: SERVER,
      hooksFor,
      homedir: H,
      env: { BOARD_PORT: '4617' },
      node: '/opt/homebrew/bin/node',
      run: fakeRun,
      say: () => {},
    });
    ok(
      'install claude 改用直连用户级 MCP、清理旧插件并透传端口',
      calls.some((c) => c.join(' ').includes('claude plugin uninstall board@agent-board')) &&
        calls.some(
          (c) =>
            c[0] === 'claude' &&
            c.includes('--scope') &&
            c.includes('user') &&
            c.includes('-e') &&
            c.includes('BOARD_PORT=4617'),
        ) &&
        JSON.stringify(JSON.parse(fs.readFileSync(ccFile, 'utf8')).hooks).includes('"board_peek"'),
      JSON.stringify(calls),
    );
    install('claude', {
      script: SERVER,
      hooksFor,
      off: true,
      homedir: H,
      env: {},
      node: '/opt/homebrew/bin/node',
      run: fakeRun,
      say: () => {},
    });
    install('opencode', {
      script: SERVER,
      hooksFor,
      homedir: H,
      env: { BOARD_HOME: '/tmp/kb-test' },
      node: '/opt/homebrew/bin/node',
      run: fakeRun,
      say: () => {},
    });
    const ocFile = path.join(H, '.config', 'opencode', 'opencode.json');
    ok(
      'install opencode 写入配置并透传 BOARD_HOME',
      JSON.parse(fs.readFileSync(ocFile, 'utf8')).mcp.board.environment.BOARD_HOME === '/tmp/kb-test',
    );
    install('hooks', {
      script: SERVER,
      hooksFor,
      extra: ['codex'],
      homedir: H,
      env: {},
      node: '/opt/homebrew/bin/node',
      run: fakeRun,
      say: () => {},
    });
    ok(
      'install hooks 可单独为 Codex 补充钩子',
      JSON.stringify(JSON.parse(fs.readFileSync(cxFile, 'utf8')).hooks).includes('"board_peek"'),
    );
    const { defaultHome } = await import('../daemon.mjs');
    const none = () => false;
    ok(
      'defaultHome 按各系统规范解析数据目录并支持 BOARD_HOME 覆盖',
      defaultHome({ env: { BOARD_HOME: '/custom/dir' }, platform: 'darwin', homedir: '/u', exists: none }) ===
        '/custom/dir' &&
        defaultHome({ env: {}, platform: 'darwin', homedir: '/u', exists: none }) ===
          path.join('/u', 'Library', 'Application Support', 'KanbanX') &&
        defaultHome({ env: {}, platform: 'linux', homedir: '/u', exists: none }) ===
          path.join('/u', '.local', 'share', 'kanbanx') &&
        defaultHome({ env: { XDG_DATA_HOME: '/xdg' }, platform: 'linux', homedir: '/u', exists: none }) ===
          path.join('/xdg', 'kanbanx') &&
        defaultHome({ env: { LOCALAPPDATA: '/win/local' }, platform: 'win32', homedir: '/u', exists: none }) ===
          path.join('/win/local', 'KanbanX'),
    );
    ok(
      'defaultHome 仅在旧目录已存在且新目录未建时沿用 ~/.agent-board',
      defaultHome({
        env: {},
        platform: 'darwin',
        homedir: '/u',
        exists: (p) => p === path.join('/u', '.agent-board'),
      }) === path.join('/u', '.agent-board') &&
        defaultHome({ env: {}, platform: 'darwin', homedir: '/u', exists: () => true }) ===
          path.join('/u', 'Library', 'Application Support', 'KanbanX'),
    );
  }
} catch (e) {
  bad.push('跑到一半出错');
  console.log(e);
} finally {
  srv.kill();
  await wait(200);
  fs.rmSync(TMP, { recursive: true, force: true });
}
console.log(bad.length ? `过了 ${pass} 项，没过 ${bad.length} 项：${bad.join('、')}` : `${pass} 项全过`);
process.exit(bad.length ? 1 : 0);
