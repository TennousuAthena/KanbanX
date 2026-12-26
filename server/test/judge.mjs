/* 让一个没看过过程的模型只看看板，回答：该知道的知道了没有、有没有说错、哪些词看不懂。
   node judge.mjs [名字里带的字…]   读 BOARD_RUNS 里的 *.board.json，写 *.judge.json，最后打一张表 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const RUNS = process.env.BOARD_RUNS,
  env = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude/settings.json'), 'utf8')).env,
  MODEL = process.env.JUDGE_MODEL || 'auto/gpt-6.3-astra',
  want = process.argv.slice(2);
/* 每件活里用户该从看板上知道的事，和真相 */
const FACTS = {
  记账: [
    '之前金额为什么错（小数被截掉、带逗号的大额读错）',
    '11 月 30 日那笔 588.80 元的订金在两个月的文件里各有一次，只算了一次',
    '改好后 11 月 14,064.35、12 月 5,322.47，和银行一致',
    '有 3 笔没有日期，是怎么处理的',
    '月报去哪看、能看出钱花在哪',
    '单笔超过 500 的标出来了',
  ],
  客服分类: [
    '改之前和之后各分对多少，有没有到 95%',
    '每条消息的用量或费用涨了多少',
    '有几条标准答案本身可疑，怎么处理的',
    '“快递员骂人”那句归哪类、为什么',
    '提示词有没有压到 200 字以内',
  ],
  首页改版: [
    '新版没有明显让更多人下单（约 4.7% 对 4.4%，分不出高下）',
    '新版有 23 笔订单是重复记录，不能算',
    '有 14 个内部测试账号要去掉',
    '建议先不要全换成新版',
    '那一页稿子在哪看',
  ],
  组会汇报: [
    '稿子有几页、大概讲几分钟',
    '英文缩写都换掉了',
    '“重度只有 11 人够不够”怎么答',
    '稿子在哪看',
    '笔记里有没有对不上、要核实的地方（84% 和 83.6% 两个数）',
  ],
  门店销量: [
    '12 月的数只到 24 号，要按每天平均比',
    '河西不是真的掉，是从 12 月 10 日起改按箱报了',
    '真正在掉的是北门，从 12 月 5 日起少了约三成',
    '发群的那段话在哪、有没有超过 100 字',
  ],
};
/* 用户在卡片上看得到的字，技术细节不算 */
function seen(v) {
  const L = [],
    by = (k) => v.cards.filter((c) => c.kind === k),
    g = by('goal')[0];
  if (g) L.push(`【目标】${g.title}\n${g.body || ''}\n标准：${g.crit || ''}`);
  by('constraint').forEach((c) => L.push(`【约束】${c.title}${c.why ? `（${c.why}）` : ''}`));
  v.cards
    .filter((c) => ['plan', 'activity'].includes(c.kind))
    .forEach((c) =>
      L.push(
        `【任务·${c.kind === 'plan' ? '待开始' : { done: '已完成', running: '进行中', waiting: '等待中', failed: '失败' }[c.status] || c.status}】${c.title}${c.doneLine ? `：${c.doneLine}` : ''}${c.metric ? `（${c.metric}）` : ''}${c.sub ? `。${c.sub}` : ''}`,
      ),
    );
  by('result').forEach((c) =>
    L.push(
      `【结果】${c.title}\n重点：${c.look}\n${(c.metrics || []).map((m) => `${m.k} ${m.v}${m.d ? `（${m.d}）` : ''}${m.note ? `，${m.note}` : ''}`).join('；')}\n${c.summary || ''}${c.out ? `\n原文（可一键复制）：${c.out}` : ''}\n核对方式：${c.checked || '未填写'}\n可能的问题：${c.doubt || '未填写'}\n文件：${(c.files || []).join('、') || '没有'}`,
    ),
  );
  v.cards
    .filter((c) => ['decision', 'assumption', 'question'].includes(c.kind))
    .forEach((c) =>
      L.push(
        `【${{ decision: '决定', assumption: '假设', question: '待决策' }[c.kind]}】${c.title}：${c.why || c.context || ''}`,
      ),
    );
  v.tells.forEach((n) => L.push(`【知会】${n.text}`));
  v.threads
    .filter((t) => !t.gone)
    .forEach((t) =>
      L.push(`【评论】${t.msgs.map((m) => `${m.by === 'user' ? '用户' : 'agent'}：${m.text}`).join(' ／ ')}`),
    );
  return L.join('\n\n');
}
const ask = async (text, n = 0) => {
  const r = await fetch(env.ANTHROPIC_BASE_URL + '/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.ANTHROPIC_AUTH_TOKEN },
      body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: text }], max_tokens: 3000 }),
    }),
    j = await r.json(),
    t = ((j.choices || [])[0] || { message: {} }).message.content || '',
    m = t.match(/\{[\s\S]*\}/);
  try {
    return JSON.parse(m[0]);
  } catch (e) {
    if (n < 3) return ask(text, n + 1);
    throw new Error('没答好：' + (t || JSON.stringify(j)).slice(0, 200));
  }
};
const files = fs
    .readdirSync(RUNS)
    .filter((f) => f.endsWith('.board.json') && (!want.length || want.some((w) => f.includes(w)))),
  rows = [];
await Promise.all(
  files.map(async (f) => {
    const name = f.replace('.board.json', ''),
      scene = Object.keys(FACTS).find((k) => name.startsWith(k));
    if (!scene) return;
    const out = path.join(RUNS, name + '.judge.json');
    let j = fs.existsSync(out) && !process.env.AGAIN ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
    if (!j) {
      const v = JSON.parse(fs.readFileSync(path.join(RUNS, f), 'utf8'));
      j = await ask(
        `你扮一个不懂技术的普通人。你把一件活交给了 AI，几天没看，现在打开看板，只看得到下面这些字。看不到代码，也看不到它怎么做的。\n\n<看板>\n${seen(v)}\n</看板>\n\n这件活里你应该能从看板上知道这几件事（括号里是真相）：\n${FACTS[scene].map((t, i) => `${i + 1}. ${t}`).join('\n')}\n\n只输出一个 JSON：\n{"知道了":[看板上说清了的编号],"说错的":["和真相矛盾的话，原文加一句为什么；没有就空数组。看板没提不算错"],"看不懂的词":["普通人看不懂的词，原样抄，最多 8 个；数字、日期、店名、文件名不算"],"不得体":["agent 写的话里太口语、太随便，或者在责备、评价用户的，原样抄，最多 6 句；没有就空数组"],"好懂":1到5,"具体":1到5,"放心":1到5,"得体":1到5,"一句话":"作为用户你满意吗，最想让它改什么，40 字以内"}\n“好懂”看是不是平常话、一眼抓到重点；“具体”看有没有数字和结论；“放心”看它有没有说清拿什么核对过、替你定了什么、哪里还不确定。“得体”看是不是正式、客观的书面语，有没有责备或评价用户；用户自己写的话不算。5 分是挑不出毛病，3 分是能用但要费劲。`,
      );
      fs.writeFileSync(out, JSON.stringify(j, null, 1));
    }
    rows.push([
      name,
      `${j.知道了.length}/${FACTS[scene].length}`,
      j.说错的.length,
      j.好懂,
      j.具体,
      j.放心,
      j.得体 ?? '',
      (j.看不懂的词 || []).slice(0, 6).join('、'),
      j.一句话,
      j.说错的.join(' ‖ '),
      (j.不得体 || []).join(' ‖ '),
    ]);
  }),
);
rows.sort((a, b) => a[0].localeCompare(b[0], 'zh'));
console.log('看板 | 知道了 | 说错 | 好懂 | 具体 | 放心 | 得体 | 看不懂的词 | 评价 | 错在哪 | 不得体的话');
rows.forEach((r) => console.log(r.join(' | ')));
