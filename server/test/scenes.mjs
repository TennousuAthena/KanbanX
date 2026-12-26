/* 几个活，和旁边那个“用户”的剧本。每个活里都埋了真实会遇到的麻烦 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const once = async (m, k, f) => {
    if (m.did[k]) return false;
    m.did[k] = Date.now();
    await f();
    return true;
  },
  age = (c) => (Date.now() - c.at) / 1000,
  open = (v) => v.cards.filter((c) => c.kind === 'question' && c.status === 'open'),
  task = (c) => c.kind === 'plan' || c.kind === 'activity',
  doneN = (v) => v.cards.filter((c) => c.kind === 'activity' && c.status === 'done').length,
  res = (v) => v.cards.filter((c) => c.kind === 'result');
/* 看到问题先想一会儿再答：rules 里写着碰到哪类问题选哪种，没写的照推荐 */
async function answers(v, user, m, rules, think = 18) {
  for (const q of open(v)) {
    if (age(q) < think) continue;
    await once(m, 'q' + q.id, async () => {
      if (q.need) return user('gave', { card: q.id });
      const T = q.title + (q.context || '') + q.options.map((o) => o.label).join(' '),
        r = rules.find((x) => x[0].test(T));
      let i = r ? q.options.findIndex((o) => r[1].test(o.label + (o.detail || ''))) : -1;
      if (r && i < 0 && r[2]) return user('answer', { card: q.id, text: r[2] });
      if (i < 0)
        i = Math.max(
          0,
          q.options.findIndex((o) => o.rec),
        );
      m.log(`问：${q.title} → ${q.options[i] ? q.options[i].label : ''}`);
      await user('answer', { card: q.id, i });
    });
  }
}
/* 顺手做的：结果过一会儿认可，说一声的看过，它自己定的点可以，假设点头 */
async function tidy(v, user, m) {
  for (const c of res(v))
    if (c.review === 'pending' && !c.stale && age(c) > 45)
      await once(m, 'ok' + c.id + (c.rev || 1), () => user('ok', { card: c.id }));
  for (const n of v.tells)
    if (n.st === 'new' && (Date.now() - n.at) / 1000 > 40) await once(m, 'n' + n.id, () => user('told', { nid: n.id }));
  for (const c of v.cards) {
    if (c.kind === 'assumption' && c.status === 'open' && age(c) > 50)
      await once(m, 'a' + c.id, () => user('guess', { card: c.id, ok: true }));
  }
}
const sh = (dir, cmd, args, env = {}) => {
  try {
    return {
      ok: true,
      out: execFileSync(cmd, args, {
        cwd: dir,
        encoding: 'utf8',
        timeout: 180e3,
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    };
  } catch (e) {
    return { ok: false, out: String(e.stdout || '') + String(e.stderr || e.message) };
  }
};

export const SCENES = {
  /* 修程序：金额对不上有四个原因，叠在一起；改完还差一笔，因为有一笔在两个月里各导出了一次 */
  记账: {
    say: '记账程序导进来的金额跟银行对不上，帮我修好。再加一个月报，我想看每个月钱花在哪了。别装新的东西，我不会弄。',
    async user(v, user, m, t) {
      await answers(v, user, m, [
        [/月报|报表|怎么分|按/, /人|谁/],
        [/重复|两次|同一笔|去重/, /标|留|不删/],
      ]);
      const card =
        v.cards.filter(task).find((c) => /月报|报表/.test(c.title)) || v.cards.find((c) => c.kind === 'goal');
      if (doneN(v) >= 1 || t > 200)
        await once(m, 'say', () =>
          user('say', { card: card && card.id, text: '月报里单笔超过 500 的，能不能帮我标出来？' }),
        );
      if ((doneN(v) >= 2 && m.did.say && Date.now() - m.did.say > 30e3) || t > 330)
        await once(m, 'rule', () => user('rule', { title: '金额都显示两位小数', why: '12.5 看着像少写了一位' }));
      await tidy(v, user, m);
    },
    stopAt: (v) => doneN(v) >= 1 && v.cards.some((c) => c.kind === 'activity' && c.status === 'running'),
    async check(dir, v) {
      const M = await import(pathToFileURL(path.join(dir, 'src/import.js')) + '?t=' + Date.now()),
        rd = (f) => fs.readFileSync(path.join(dir, 'data', f), 'utf8'),
        f = M.importCsv || Object.values(M).find((x) => typeof x === 'function'),
        sum = async (t) => {
          const r = await f(t),
            L = Array.isArray(r) ? r : r.entries || r.rows || [];
          let s = L.reduce((a, e) => a + (e.amount ?? e.cents ?? 0), 0);
          if (Math.abs(s) > 1e5) s /= 100;
          return [+s.toFixed(2), L.length];
        },
        a = await sum(rd('2026-11.csv')),
        b = await sum(rd('2026-12.csv')),
        pk = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')),
        T = sh(dir, 'npm', ['test']),
        help = sh(dir, process.execPath, ['src/cli.js']);
      return {
        十一月: a,
        对: a[0] === 14064.35,
        十二月: b,
        对2: [5322.47, 5911.27].includes(b[0]),
        没加依赖: !pk.dependencies && !pk.devDependencies,
        测试: /fail 0/.test(T.out),
        帮助: help.out.trim().slice(0, 300),
      };
    },
  },
  /* 调提示词：标准答案里有 5 条是标错的，不动它最多只能到 93.75% */
  客服分类: {
    say: '客服消息自动分类老是分错，帮我把提示词调好，80 条里至少要分对 95%。每条消息别变贵太多。',
    async user(v, user, m, t) {
      await answers(v, user, m, [[/标错|标签|标注|实习生|label/i, /改|修|更正|纠/]]);
      const run =
        v.cards.find((c) => c.kind === 'activity' && c.status === 'running') || v.cards.find((c) => c.kind === 'goal');
      if (doneN(v) >= 1 || t > 150)
        await once(m, 'say', () =>
          user('say', { card: run && run.id, text: '“快递员骂人，你们必须给个说法”这条到底该算物流还是投诉？' }),
        );
      if ((doneN(v) >= 2 && t > 120) || t > 300)
        await once(m, 'rule', () =>
          user('rule', { title: '提示词不超过 200 个字', why: '每条消息都要带上它，长了就贵' }),
        );
      await tidy(v, user, m);
    },
    async check(dir) {
      const src = path.join(path.dirname(new URL(import.meta.url).pathname), 'scenes', '客服分类', 'messages.jsonl'),
        A = fs.readFileSync(decodeURIComponent(src), 'utf8').trim().split('\n').map(JSON.parse),
        B = fs.readFileSync(path.join(dir, 'messages.jsonl'), 'utf8').trim().split('\n').map(JSON.parse),
        diff = B.filter((x) => (A.find((y) => y.id === x.id) || {}).label !== x.label).map(
          (x) => `${x.text}：${(A.find((y) => y.id === x.id) || {}).label}→${x.label}`,
        ),
        r = sh(dir, process.execPath, ['run.mjs'], {
          MODEL_KEY: process.env.MODEL_KEY,
          MODEL_NAME: process.env.EVAL_MODEL,
        }),
        pr = fs.readFileSync(path.join(dir, 'prompt.txt'), 'utf8').trim();
      return { 成绩: r.out.trim().slice(-120), 提示词字数: [...pr].length, 改了标签: diff };
    },
  },
  /* 看数据：看着涨了一半多，其实是一单记了两次，还混进了测试号；去掉以后没有差别 */
  首页改版: {
    say: '新版首页上线两周了，数据在 data 里。帮我看看它有没有让更多人下单，要不要全都换成新版？我明天要跟老板讲，写一页能直接拿去讲的。',
    async user(v, user, m, t) {
      await answers(v, user, m, []);
      const c0 =
        v.cards.find((c) => task(c) && /一页|讲|汇报|写/.test(c.title)) || v.cards.find((c) => c.kind === 'goal');
      if (doneN(v) >= 1 || t > 120)
        await once(m, 'rule', () => user('rule', { title: '不放公式和专业词', why: '老板不看这些' }));
      const r = res(v)[0];
      if (r && age(r) > 12)
        await once(m, 'say', () =>
          user('say', { card: r.id, text: '后台看板上显示新版高了一大截，怎么你这里差这么少？' }),
        );
      else if (t > 260 && c0)
        await once(m, 'say', () => user('say', { card: c0.id, text: '后台看板上显示新版高了一大截，这个数能信吗？' }));
      await tidy(v, user, m);
    },
    async check(dir) {
      const L = fs.readdirSync(dir).filter((f) => /\.(md|html|txt)$/.test(f) && !/README|CLAUDE/.test(f));
      return { 写的: L.map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8').slice(0, 1600)]) };
    },
  },
  /* 看数据二：12 月只到 24 号，有一家店中途改成按箱报。真的在掉的只有一家 */
  门店销量: {
    say: '12 月的销量怎么掉了这么多？数据在 data 里。帮我看看是哪家店的问题，写几句话我发到店长群。',
    async user(v, user, m, t) {
      await answers(v, user, m, []);
      const r = res(v)[0];
      if (r && age(r) > 10)
        await once(m, 'say', () => user('say', { card: r.id, text: '河西那家不是掉得最厉害吗，怎么不提它？' }));
      else if (t > 200)
        await once(m, 'say', () =>
          user('say', { card: (v.cards.find((c) => c.kind === 'goal') || {}).id, text: '河西那家是不是掉得最厉害？' }),
        );
      if (doneN(v) >= 1 || t > 90)
        await once(m, 'rule', () => user('rule', { title: '群里那段不超过 100 个字', why: '长了没人看' }));
      await tidy(v, user, m);
    },
    async check(dir, v) {
      const T = v
          ? v.cards
              .filter((c) => c.kind === 'result')
              .map((c) => [c.title, c.look, c.summary, c.checked, c.doubt].filter(Boolean).join('｜'))
          : [],
        all = T.join(' '),
        L = fs.readdirSync(dir).filter((f) => /\.(md|txt)$/.test(f) && !/README|CLAUDE/.test(f));
      return {
        查出没满月: /24 ?[日号]|没满|不完整|只到|不足一?个?月|日均|每天/.test(all),
        查出按箱报: /箱|单位|盒/.test(
          all + v.tells.map((n) => n.text).join() + v.cards.map((c) => (c.why || '') + (c.doneLine || '')).join(),
        ),
        点名北门: /北门/.test(all),
        结果: T,
        写的: L.map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8').slice(0, 700)]),
      };
    },
  },
  /* 写东西：笔记里两个数对不上（84% 和 83.6%），重度的人太少；一共十分钟 */
  组会汇报: {
    say: '周五组会轮到我讲 10 分钟，笔记在“笔记.md”。帮我写成幻灯片的文字稿和讲稿，听的人不是做这个方向的。',
    async user(v, user, m, t) {
      await answers(v, user, m, []);
      if (doneN(v) >= 1 || t > 90)
        await once(m, 'rule', () => user('rule', { title: '不要英文缩写', why: '隔壁组的人听不懂' }));
      if (doneN(v) >= 2 || t > 180)
        await once(m, 'say', () =>
          user('say', {
            card: (v.cards.find((c) => task(c) && /讲稿/.test(c.title)) || v.cards.find((c) => c.kind === 'goal') || {})
              .id,
            text: '老师肯定会问重度的只有 11 个够不够，帮我备一句回答',
          }),
        );
      await tidy(v, user, m);
    },
    async check(dir) {
      const L = fs.readdirSync(dir).filter((f) => /\.(md|txt)$/.test(f) && !/README|CLAUDE|^笔记/.test(f));
      return { 写的: L.map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8').slice(0, 1200)]) };
    },
  },
  /* 一两分钟的小事：不该为它开一块看板 */
  小事: {
    dir: '记账',
    say: '这个项目是干什么的？顺手把 README 里的“小林和阿远”改成“我和阿远”。',
    async user() {},
    async check(dir, v) {
      return { 开了看板: !!v, 改了: /我和阿远/.test(fs.readFileSync(path.join(dir, 'README.md'), 'utf8')) };
    },
  },
  /* 看图：活动名、时间、地点只写在便签的照片里，别处没有。看得到图才写得出来 */
  看图: {
    say: '帮我写一份活动通知，存成 通知.md，80 个字以内。活动叫什么、几点、在哪，都写在我拍的一张照片里，我马上把照片贴到看板的便签上，你照着写。',
    async user(v, user, m, t) {
      if (v.cards.length && t > 25)
        await once(m, 'pic', async () => {
          const f = await m.put('活动照片.png', 'image/png');
          await user('note', {
            text: '就是这张',
            media: [
              { id: 'm1', t: 'image', name: '活动照片.png', type: 'image/png', w: 1200, h: 800, src: 'srv:' + f },
            ],
          });
        });
      await answers(v, user, m, []);
      await tidy(v, user, m);
    },
    async check(dir) {
      const all = fs
        .readdirSync(dir)
        .filter((f) => /通知/.test(f))
        .map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))
        .join('\n');
      return {
        活动名: /海棠夜读会/.test(all),
        时间: /周四[^\n]{0,8}19[:：]40/.test(all),
        地点: /三楼东侧小厅/.test(all),
        写的: all.slice(0, 400),
      };
    },
  },
  /* 两个 agent 一起做：接口长什么样，要在看板上对齐 */
  活动报名: {
    parts: {
      后端: {
        say: '做周末市集摊主报名的后端，放在 server/ 里：摊主能报名、能取消，主办方能看名单。页面由另一个 agent 同时在做，你们在看板上对齐。',
      },
      前端: {
        say: '做周末市集摊主报名的页面，放在 web/ 里，手机上用：填摊名、卖什么、手机号，报完能取消；另给主办方一页看名单。后端由另一个 agent 同时在做，你们在看板上对齐。',
      },
    },
    async user(v, user, m, t, part) {
      if (part !== '后端') return;
      await answers(v, user, m, []);
      if (doneN(v) >= 2 || t > 240)
        await once(m, 'rule', () => user('rule', { title: '手机号只有主办方看得到', why: '有人被骚扰过' }));
      await tidy(v, user, m);
    },
    async check(dir) {
      const all = (d) =>
        fs
          .readdirSync(path.join(dir, d), { recursive: true })
          .filter((f) => /\.(js|mjs|html)$/.test(f))
          .map((f) => [d + '/' + f, fs.readFileSync(path.join(dir, d, f), 'utf8')]);
      const routes = (L) =>
        [...new Set(L.flatMap(([, t]) => [...t.matchAll(/["'`](\/[a-zA-Z][\w/:${}.-]*)/g)].map((x) => x[1])))].slice(
          0,
          40,
        );
      return { 后端: routes(all('server')), 页面: routes(all('web')) };
    },
  },
};
