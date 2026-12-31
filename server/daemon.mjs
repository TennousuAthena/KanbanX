/* =========================================================
   看板服务：一直开着的那一个。
   存每块看板发生过的事，接 agent 的调用，把变化推给页面。
   只在本机听，不联网，不装依赖。默认存于各系统标准应用数据目录（环境变量 BOARD_HOME 可更改）
   ========================================================= */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mediaStore } from './media.mjs';
import { HOST } from './host.ts';

/* 默认数据目录：遵循各系统规范（macOS Application Support、Linux XDG、Windows LocalAppData）；
   若旧目录 ~/.agent-board 已存在且新目录尚未创建，自动沿用以兼容既有数据 */
export function defaultHome({
  env = process.env,
  platform = process.platform,
  homedir = os.homedir(),
  exists = fs.existsSync,
} = {}) {
  if (env.BOARD_HOME) return env.BOARD_HOME;
  const standard =
    platform === 'darwin'
      ? path.join(homedir, 'Library', 'Application Support', 'KanbanX')
      : platform === 'win32'
        ? path.join(env.LOCALAPPDATA || path.join(homedir, 'AppData', 'Local'), 'KanbanX')
        : path.join(env.XDG_DATA_HOME || path.join(homedir, '.local', 'share'), 'kanbanx');
  const legacy = path.join(homedir, '.agent-board');
  return !exists(standard) && exists(legacy) ? legacy : standard;
}

const HERE = path.dirname(fileURLToPath(import.meta.url)),
  ROOT = path.dirname(HERE),
  HOME = defaultHome(),
  PORT = +(process.env.BOARD_PORT || 4517),
  MIN = 60e3;
/* 服务自己的代码：这几处改了，下一个会话会把服务换成新的 */
const CODE = () => [
  ...['core', 'server']
    .flatMap((d) =>
      fs
        .readdirSync(path.join(ROOT, d), { recursive: true })
        .filter((f) => /\.(ts|mjs)$/.test(f) && !f.startsWith('test'))
        .map((f) => path.join(ROOT, d, f)),
    )
    .sort(),
  path.join(ROOT, 'demo.html'),
];
export const builtOf = () =>
  Math.max(
    ...CODE().map((f) => {
      try {
        return fs.statSync(f).mtimeMs;
      } catch (e) {
        return 0;
      }
    }),
  );
export const versionOf = () => {
  const h = crypto.createHash('sha1');
  for (const f of CODE()) {
    try {
      if (f.endsWith('.html')) h.update(String(fs.statSync(f).mtimeMs));
      else h.update(fs.readFileSync(f));
    } catch (e) {
      /* 页面还没拼出来 */
    }
  }
  return h.digest('hex').slice(0, 10);
};

/* 网页的样式常写在另一个文件里。预览关在沙盒里取不到，替它放进去；find 只认项目文件夹里的，外面的、网上的不取 */
export const withCss = (html, find) =>
  String(html).replace(/<link\b[^>]*>/gi, (tag) => {
    const h = (tag.match(/\bhref\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
    if (!h || !/\brel\s*=\s*["']?stylesheet/i.test(tag) || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(h)) return tag;
    try {
      const p = find(h.split(/[?#]/)[0].replace(/^\/+/, ''));
      return p && fs.statSync(p).size < 300e3
        ? `<style>${fs.readFileSync(p, 'utf8').replace(/<\/(?=style)/gi, '<\\/')}</style>`
        : tag;
    } catch (e) {
      return tag;
    }
  });

/* ---------- 存盘 ---------- */
const readJSON = (f, d) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch (e) {
    return d;
  }
};
const writeJSON = (f, v) => {
  const t = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(t, JSON.stringify(v), { mode: 0o600 });
  fs.renameSync(t, f);
}; // 先写旁边再换过去，断电也不会剩半个
const file = (...p) => path.join(HOME, ...p),
  logFile = (id) => file('boards', id + '.jsonl');
function readLog(id) {
  try {
    return fs
      .readFileSync(logFile(id), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch (e) {
          return null;
        }
      })
      .filter(Boolean);
  } catch (e) {
    return [];
  }
}

export async function serve({ quiet } = {}) {
  fs.mkdirSync(file('boards'), { recursive: true, mode: 0o700 });
  const LOG_MAX = 2 * 1024 * 1024,
    logPath = file('service.log');
  let logBytes = (() => {
    try {
      return fs.statSync(logPath).size;
    } catch (e) {
      return 0;
    }
  })();
  const ver = versionOf(),
    built = builtOf(),
    token = readJSON(file('daemon.json'), {}).token || crypto.randomBytes(18).toString('base64url'),
    say = (...a) => {
      const l = `${new Date().toISOString()} ${a.join(' ')}\n`;
      try {
        if (logBytes >= LOG_MAX) {
          fs.renameSync(logPath, logPath + '.1');
          logBytes = 0;
        }
        fs.appendFileSync(logPath, l);
        logBytes += Buffer.byteLength(l);
      } catch (e) {
        /* 记不了就算了 */
      }
      if (!quiet) process.stderr.write(l);
    };
  // IX：项目和看板的名单，页面和 agent 都会改；ME：你自己的（停在哪、镜头、聊天），只有页面用；AT：每个 agent 看到第几条了
  const IX = readJSON(file('index.json'), { rev: 0, projects: [], boards: {}, shelf: [] }),
    ME = readJSON(file('me.json'), {}),
    AT = readJSON(file('read.json'), {}),
    clients = new Set(),
    sess = new Map(),
    waits = new Set();
  let t1 = 0,
    t2 = 0,
    t3 = 0;
  const saveIX = () => {
      IX.rev++;
      clearTimeout(t1);
      t1 = setTimeout(() => writeJSON(file('index.json'), IX), 60);
    },
    saveME = () => {
      clearTimeout(t2);
      t2 = setTimeout(() => writeJSON(file('me.json'), ME), 200);
    },
    saveAT = () => {
      clearTimeout(t3);
      t3 = setTimeout(() => writeJSON(file('read.json'), AT), 200);
    },
    flush = () => {
      writeJSON(file('index.json'), IX);
      writeJSON(file('me.json'), ME);
      writeJSON(file('read.json'), AT);
    };
  const push = (o, but) => {
    const l = `data: ${JSON.stringify(o)}\n\n`;
    for (const c of clients) if (c !== but) c.res.write(l);
  };
  for (const id in IX.boards) HOST.board(IX.boards[id], readLog(id));
  HOST.projects(IX.projects);
  const pub = () => ({
    rev: IX.rev,
    projects: IX.projects,
    boards: Object.values(IX.boards)
      .filter((b) => !b.gone)
      .map(({ roots: _, ...b }) => b),
    shelf: IX.shelf,
  });
  /* 页面每收到一条都要重画一遍，所以名单和在线状态没变就不推。连上又断、断了又连的，等它稳下来再说 */
  let sentIX = '',
    sentOn = '',
    tOn = 0;
  const tellIX = (but) => {
      const p = pub(),
        k = JSON.stringify({ ...p, rev: 0 });
      if (k === sentIX) return;
      sentIX = k;
      push({ t: 'index', index: p }, but);
    },
    tell = () => {
      HOST.projects(IX.projects);
      saveIX();
      tellIX();
    };
  /* 谁在线：同一条线可能有好几个会话，有一个在就算在 */
  const who = (b, a) =>
      [...sess.values()].filter((s) => s.on && Object.values(s.as).some((x) => x.board === b && x.agent === a)),
    onMap = () => {
      const o = {};
      for (const id in IX.boards)
        for (const a of IX.boards[id].agents) {
          const w = who(id, a.id);
          (o[id] = o[id] || {})[a.id] = {
            on: w.length > 0,
            by: w[0] ? w[0].label : a.by || '',
            at: (AT[id] || {})[a.id + '@'] || 0,
          };
        }
      return o;
    },
    tellOn = () => {
      clearTimeout(tOn);
      tOn = setTimeout(() => {
        const o = onMap(),
          k = JSON.stringify(o, (n, v) => (n === 'at' ? undefined : v));
        if (k === sentOn) return;
        sentOn = k;
        push({ t: 'on', on: o });
      }, 150);
    };

  /* 每条事件：写进文件，推给页面，叫醒在等的 agent */
  let from = null;
  HOST.out = (id, e) => {
    fs.appendFileSync(logFile(id), JSON.stringify(e) + '\n');
    push({ t: 'ev', b: id, i: e.i, e }, from);
    if (e.by === 'user' || e.type === 'comment') for (const w of waits) if (w.b === id && w.a !== e.by) w.poke();
  };

  /* ---------- 文件：只给 agent 交上来的那几个，而且要在项目文件夹里 ---------- */
  const inside = (dir, f) => {
    try {
      const d = fs.realpathSync(dir),
        p = fs.realpathSync(path.resolve(dir, f)),
        r = path.relative(d, p);
      return r && !r.startsWith('..') && !path.isAbsolute(r) && fs.statSync(p).isFile() ? p : null;
    } catch (e) {
      return null;
    }
  };
  const roots = (b) => [...new Set([b.dir, ...(b.roots || [])].filter(Boolean))],
    found = (b, f) =>
      roots(b)
        .map((r) => inside(r, f))
        .find(Boolean) || null; // 这块看板的文件可能在哪几个地方：项目文件夹，和各个工作副本
  const MEDIA = mediaStore({
    home: HOME,
    boards: () => Object.values(IX.boards),
    logOf: (id) => {
      try {
        return fs.readFileSync(logFile(id), 'utf8');
      } catch (e) {
        return '';
      }
    },
    say,
  });
  HOST.media = (b, ref) => MEDIA.find(b, ref);
  const TYPE = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
  };

  /* ---------- agent 开工：找到这块看板，坐到自己的位置上 ---------- */
  const LABEL = {
    'claude-code': 'Claude Code',
    'codex-mcp-client': 'Codex',
    codex: 'Codex',
    opencode: 'OpenCode',
    'cursor-vscode': 'Cursor',
    cursor: 'Cursor',
    cline: 'Cline',
    zed: 'Zed',
  };
  function open(s, x) {
    const dir = s.dir,
      str = (v) => String(v ?? '').trim(),
      callme = str(x.me) || str(x.name),
      url = `http://127.0.0.1:${PORT}/`;
    let pj = IX.projects.find((p) => p.dir === dir),
      mine = pj ? pj.boards.map((id) => IX.boards[id]).filter((b) => b && !b.gone) : [];
    const packed = IX.shelf.map((r) => IX.boards[r[0]]).filter((b) => b && b.dir === dir && !b.gone),
      all = [...mine, ...packed];
    const line = (b) => {
        const o = HOST.about(b.id);
        return `「${b.name}」${o.goal ? `：${o.goal}` : ''}（已完成 ${o.done} 项，未完成 ${o.open} 项${packed.includes(b) ? '，已归档' : ''}）`;
      },
      want = str(x.board),
      goal = str(x.goal),
      fresh = x.new_board === true || /^(true|yes|1)$/i.test(str(x.new_board));
    const free = Object.values(IX.boards).filter((y) => !y.gone && !y.dir),
      take = (y) => {
        y.dir = dir;
        const q = IX.projects.find((p) => p.boards.includes(y.id));
        if (q && !q.dir && !pj) {
          q.dir = dir;
          pj = q;
        }
        return y;
      }; // 页面上建好、还没人接的
    {
      const now = s.as[s.me],
        c = now && IX.boards[now.board];
      if (c && !c.gone && c.auto && want && want !== c.name && !fresh && !all.some((y) => y.name === want)) {
        c.name = want.replace(/[「」]/g, '').slice(0, 10);
        delete c.auto;
        HOST.rename(c.id, c.name);
        HOST.addGoal(c.id, now.agent, x);
        tell();
        return { text: `看板已重命名为「${c.name}」，请继续执行。` };
      }
    }
    let b = want ? all.find((y) => y.name === want || y.id === want) || null : null,
      made = false,
      hints = [];
    if (!b && !fresh) {
      const f =
        (want && free.find((y) => y.name === want || y.id === want)) ||
        (goal &&
          free
            .map((y) => [HOST.alike(HOST.about(y.id).goal, goal), y])
            .filter((r) => r[0] >= 0.5)
            .sort((p, q) => q[0] - p[0])
            .map((r) => r[1])[0]);
      if (f) b = take(f);
    }
    if (!b && !fresh && all.length) {
      const sim = goal
        ? all.map((y) => [HOST.alike(HOST.about(y.id).goal, goal), y]).sort((p, q) => q[0] - p[0])[0]
        : null;
      if (sim && sim[0] >= 0.5) b = sim[1];
      else if (!goal) b = mine.slice().sort((p, q) => HOST.about(q.id).upd - HOST.about(p.id).upd)[0] || packed[0];
      else
        return {
          text: `此文件夹已有看板：\n${all.map((y) => '- ' + line(y)).join('\n')}\n\n如用户本次提出的是同一项工作，请以 board: "${all[0].name}" 再次调用；如为另一项工作，请加上 new_board: true。`,
        };
    }
    if (!b) {
      if (!goal)
        return {
          text:
            (free.length
              ? `用户已在页面上新建、尚无 agent 接手的看板：\n${free.map((y) => '- ' + line(y)).join('\n')}\n如本次工作对应其中之一，请以 board: "${free[0].name}" 再次调用。\n\n`
              : '') +
            '此文件夹尚无看板。请将用户的需求写为目标，再次调用 board_open：goal（希望达成的结果，一句话）、why、criteria（判断完成的依据，2 至 4 条）、constraints（用户提出的限制）、board（看板名称）、me（你的称呼）、job（你的职责）。',
        };
      if (!pj) {
        pj = {
          id: 'p' + crypto.randomBytes(4).toString('hex'),
          name: path.basename(dir).slice(0, 14) || '项目',
          color: HOST.pcolors[IX.projects.length % HOST.pcolors.length],
          boards: [],
          dir,
        };
        IX.projects.push(pj);
      }
      const nb = {
        id: 'b' + crypto.randomBytes(4).toString('hex'),
        name: (
          want ||
          goal
            .replace(/^(?:查清|弄清|看清|搞清|判断|把|让|给)?[\d\s]*(?:条|个|份|张|笔|次|页|月)?/, '')
            .split(/[，,。；;：:（(、\d≥]/)
            .map((y) => y.trim())
            .find((y) => y.length > 1) ||
          goal
        )
          .replace(/[「」]/g, '')
          .replace(/^(.{4,9}?)(?:和|与|并|、|的).*$/, (m, h) => (m.length > 10 ? h : m))
          .slice(0, 10),
        icon: null,
        agents: [],
        dir,
        made: Date.now(),
        ...(want ? {} : { auto: 1 }),
      };
      IX.boards[nb.id] = nb;
      pj.boards.push(nb.id);
      HOST.board({ ...nb, agents: [{ id: 'x', name: '助手', c: HOST.colors[0] }] }, []);
      b = nb;
      made = true;
    }
    if (packed.includes(b)) {
      IX.shelf = IX.shelf.filter((r) => r[0] !== b.id);
      if (!pj) pj = IX.projects.find((p) => p.dir === dir);
      if (pj && !pj.boards.includes(b.id)) pj.boards.push(b.id);
    }
    // 坐哪：称呼对得上就是那条线；上一位走了就接着他的；还有人在，就另起一条
    let name = (callme || s.label || '助手').replace(/[「」\s]/g, '').slice(0, 6),
      a = b.agents.find((y) => y.name === name || y.id === name),
      took = false;
    const busy = a && who(b.id, a.id).some((o) => o !== s);
    if (busy) {
      let n = 2;
      while (b.agents.some((y) => y.name === name + n)) n++;
      name += n;
      a = null;
    }
    if (a) took = !Object.values(s.as).some((y) => y.board === b.id && y.agent === a.id);
    if (!a && !busy) {
      const e = b.agents.filter((y) => !y.by && !(AT[b.id] || {})[y.id + '@']);
      if (e.length === 1 && b.agents.length === 1) {
        a = e[0];
        if (a.name === '助手') a.name = name;
        else name = a.name;
        took = true;
      }
    }
    if (!a) {
      a = {
        id: 'a' + crypto.randomBytes(3).toString('hex'),
        name,
        c:
          HOST.colors.find((c) => !b.agents.some((y) => y.c === c)) ||
          HOST.colors[b.agents.length % HOST.colors.length],
        job: str(x.job).slice(0, 16),
      };
      b.agents = HOST.looks([...b.agents, a]);
      a = b.agents.find((y) => y.id === a.id);
    } else if (x.job && !a.job) a.job = str(x.job).slice(0, 16);
    a.by = s.label;
    if (s.root !== b.dir && !(b.roots || []).includes(s.root)) b.roots = [...(b.roots || []), s.root].slice(-12);
    HOST.agents(b.id, b.agents);
    s.as[name] = { board: b.id, agent: a.id, name };
    s.me = name;
    if (made) {
      hints = HOST.found(b.id, a.id, x);
      if (b.auto)
        hints = [
          `看板尚未命名，暂用「${b.name}」。请拟定 2 至 6 个字的名称，再次调用 board_open 并填写 board 即可修改`,
          ...hints,
        ].slice(0, 2);
    } else HOST.addGoal(b.id, a.id, x);
    if (took) HOST.wake(b.id, a.id);
    const gone = b.agents.filter((y) => y !== a && !who(b.id, y.id).length),
      left = HOST.about(b.id).left.filter((y) => gone.some((g) => g.id === y.id)),
      page = HOST.brief(b.id, a.id);
    HOST.readNotes(b.id, a.id);
    (AT[b.id] = AT[b.id] || {})[a.id] = HOST.size(b.id) - 1;
    AT[b.id][a.id + '@'] = Date.now();
    saveAT();
    tell();
    tellOn();
    const mineLeft = HOST.about(b.id).left.find((y) => y.id === a.id);
    return {
      text: `${made ? '已新建' : '已打开'}看板「${b.name}」，你是「${name}」。页面在 ${url}#${b.id}${made ? '。请先告知用户可在此查看，再继续执行' : ''}\n\n${page}\n\n---\n${made ? '下一步：用 board_plan 安排任务，然后开始执行。' : mineLeft ? `下一步：你的工作线上有 ${mineLeft.n} 项未完成的任务，已在上方列出，请继续执行。` : left.length ? `「${left[0].name}」的工作线上有 ${left[0].n} 项未完成的任务，该 agent 已离线。如需接手，请以 me: "${left[0].name}" 再次调用；如不属于你的职责，请安排自己的任务。` : '下一步：用 board_plan 安排任务，然后开始执行。'}${hints.length ? `\n\n请修改以下内容，便于用户理解：\n${hints.map((h) => '- ' + h).join('\n')}` : ''}`,
    };
  }

  /* ---------- 一次工具调用 ---------- */
  const NEED = '尚未启动。请先调用 board_open，获取目标与用户已作出的决策';
  async function call(s, tool, x, gone) {
    const quiet = s.said ? Date.now() - s.said : 0;
    s.last = s.said = Date.now();
    s.n = s.nags = 0;
    s.nag = 0;
    if (tool === 'board_open') return open(s, x);
    const names = Object.keys(s.as);
    if (!names.length) return { isError: true, text: NEED };
    const w = String(x.me || '').replace(/^「|」$/g, ''),
      me = s.as[w] || (names.length === 1 ? s.as[names[0]] : null);
    if (!me)
      return { isError: true, text: `此会话中有多个 agent：${names.join('、')}。请加上 me: "你的称呼" 以说明身份` };
    const { board: b, agent: a } = me;
    if (!IX.boards[b] || IX.boards[b].gone) return { isError: true, text: '用户已删除此看板，请向用户确认是否继续' };
    const at = (AT[b] = AT[b] || {}),
      sent = s.sent > (at[a] ?? -1) ? s.sent : 0;
    if (sent && tool === 'board_reply') {
      at[a] = sent;
      s.ears = true;
      s.deaf = false;
    }
    const again = sent && tool !== 'board_reply',
      k0 = at[a] ?? HOST.size(b) - 1;
    at[a + '@'] = Date.now();
    HOST.file = (f) => {
      const p = [s.cwd, s.root, s.dir].map((r) => inside(r, f)).find(Boolean);
      return p ? { name: path.basename(p), path: p } : null;
    };
    if (tool === 'board_wait') {
      const st = HOST.waitWhat(b, a),
        ms = Math.max(5e3, Math.min(s.hold || 50e3, (+x.minutes || 10) * MIN));
      if (!HOST.hasNews(b, a, k0)) {
        if (st.next && !st.safe) return { text: `当前没有待用户答复的问题，且${st.next}尚未开始，请先执行该任务` };
        await new Promise((res) => {
          let t = 0;
          const w = {
              b,
              a,
              poke: () => {
                clearTimeout(t);
                t = setTimeout(() => {
                  if (HOST.hasNews(b, a, k0)) end();
                }, 1500);
              },
            },
            end = () => {
              clearTimeout(t);
              clearTimeout(lim);
              clearInterval(keep);
              waits.delete(w);
              res();
            },
            lim = setTimeout(end, ms),
            keep = setInterval(() => {
              s.last = at[a + '@'] = Date.now();
              if (gone && gone()) end();
            }, 5e3);
          waits.add(w);
        });
      }
      if (gone && gone()) return { text: '' };
      const r = HOST.tail(b, a, k0, [], { again });
      at[a] = r.k;
      s.sent = null;
      saveAT();
      if (r.todo || r.notes) return { text: (r.todo ? '已收到回复。' : '用户更新了便签。') + r.text };
      const n = HOST.waitWhat(b, a);
      return {
        text: `已等待 ${Math.round(ms / MIN) || 1} 分钟，尚未收到回复。${n.asks.length ? `仍在等待：${n.asks.join('、')}。` : ''}\n${n.next ? `请先执行不受影响的${n.next}。` : '请勿代替用户作出最终决定。可以恢复的，先按你推荐的方案执行，用 board_decide 记录并加 assume: true；不可恢复的，请停止在此。也可再次等待，或先结束：用户答复后，下次启动时将看到。'}${r.text}`,
      };
    }
    let r;
    try {
      r = HOST.call(b, a, tool, x);
      if (r.met && !s.met) s.met = { t: r.met, at: Date.now() };
      if (tool === 'board_result' && !r.error) s.met = { gone: 1 };
    } catch (e) {
      say('工具出错', tool, e.stack || e);
      return { isError: true, text: '看板服务出错：' + e.message };
    }
    const H = r.hints || [];
    if (quiet > 8 * MIN && !H.length && !s.hooked)
      H.push(`距上次更新已 ${Math.round(quiet / MIN)} 分钟。用户的留言仅随返回内容送达，更新间隔请不超过五分钟`);
    const t = HOST.tail(b, a, k0, H, { again });
    at[a] = t.k;
    s.sent = null;
    s.due = null;
    saveAT();
    return { isError: !!r.error, ...withPics(b, r, t.text) };
  }
  /* 便签里的图，读到的时候直接给它看，一次最多四张；多出来的、太大的只说在哪 */
  function withPics(b, r, more) {
    const L = r.look || [],
      P = [],
      rest = [];
    if (!L.length) return { text: r.text + more };
    for (const m of L) {
      const i = P.length < 4 ? MEDIA.look(b, m) : null;
      if (i) P.push([m, i]);
      else rest.push(m);
    }
    const text =
      r.text +
      (P.length ? `\n\n图片随后附上，共 ${P.length} 张。` : '') +
      (rest.length
        ? `\n\n${P.length ? '另有' : '有'} ${rest.length} 张图片未附上（一次最多 4 张，每张不超过 1.5 MB），可按路径查看：${rest.map((m) => MEDIA.find(b, m.src) || `“${m.name}”（文件已不存在）`).join('、')}`
        : '') +
      more;
    return {
      text,
      content: [
        { type: 'text', text },
        ...P.flatMap(([m, i], n) => [{ type: 'text', text: `图片 ${n + 1}：“${m.name}”（卡片 ${m.id}）` }, i]),
      ],
    };
  }

  /* ---------- 钩子来看一眼：agent 埋头干活时，他说的话也送得到；太久没报，提醒一句；没收好就先别收工 ----------
     两条路送话：一批工具做完时附上一句（work）；附了几步还没反应，或者他要它停手，就在下一步动手之前拦一下（pre），话写进工具结果里。
     有的线路会把附上的那句丢掉，所以附过的不算读过，下次它调看板工具时再带一遍 */
  const NAG = +(process.env.BOARD_NAG_MIN || 4) * MIN,
    MET = +(process.env.BOARD_MET_SEC || 90) * 1000;
  function peek(s, x) {
    const ev = String(x.event || ''),
      now = Date.now(),
      H = x.as || { prompt: 'UserPromptSubmit', work: 'PostToolBatch', back: 'SessionStart' }[ev],
      add = (t) => (t ? { hookSpecificOutput: { hookEventName: H, additionalContext: '看板：' + t } } : {}),
      halt = (t) => ({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: '看板有新消息。此步骤尚未执行，请先阅读并处理，再继续该步骤。' + t,
        },
      }),
      me = s.as[s.me];
    if (/^mcp__.*board|^ToolSearch$/.test(String(x.tool || ''))) return {};
    if (x.agent) {
      if (me && AT[me.board]) AT[me.board][me.agent + '@'] = now;
      return {};
    } // 子 agent 干的活，不打扰它
    if (!me || !IX.boards[me.board] || IX.boards[me.board].gone) {
      if (ev === 'work') {
        s.n = (s.n || 0) + 1;
        if (s.n === 8 && !s.hint && now - s.since > 45e3) {
          s.hint = 1;
          return add(
            '你已执行一段时间，但看板上没有任何内容。如为正式任务，请先调用 board_open，再继续执行；简单问答则无需使用。',
          );
        }
        return {};
      }
      if (ev === 'prompt' && !s.told) {
        s.told = 1;
        const L = Object.values(IX.boards).filter((b) => b.dir === s.dir && !b.gone);
        if (L.length)
          return add(
            `此文件夹中有${L.length > 1 ? ` ${L.length} 个` : ''}看板${L.slice(0, 4)
              .map((b) => {
                const o = HOST.about(b.id);
                return `「${b.name}」（已完成 ${o.done} 项，未完成 ${o.open} 项）`;
              })
              .join('、')}。如需执行任务，请先调用 board_open 并从上次的位置继续。`,
          );
      }
      return {};
    }
    const { board: b, agent: a, name } = me,
      at = (AT[b] = AT[b] || {}),
      k0 = at[a] ?? HOST.size(b) - 1,
      seen = Math.max(k0, s.sent ?? -1),
      top = HOST.size(b) - 1,
      give = () => {
        const r = HOST.tail(b, a, k0, [], { again: s.sent > k0 });
        at[a] = r.k;
        s.sent = null;
        saveAT();
        return r.text;
      };
    at[a + '@'] = now;
    if (ev === 'pre') {
      if (seen < top) {
        const N = HOST.tail(b, a, seen, [], { dry: true });
        if (N.stop || (s.deaf && N.todo)) return halt(give());
      } // 他要它停手，或者这条线路附话送不到：现在就拦
      if (
        !s.ears &&
        s.sent > k0 &&
        (s.sentN >= 3 || (s.sentN >= 1 && now - s.sentAt > 12e3)) &&
        HOST.tail(b, a, k0, [], { dry: true }).todo
      ) {
        s.deaf = true;
        return halt(give());
      }
      const P = HOST.stopped(b, a);
      if (P) return halt('\n' + P);
      if (s.met && s.met.at && now - s.met.at > MET) {
        const t = s.met.t;
        s.met = { gone: 1 };
        if (!HOST.now(b, a, k0).made)
          return halt(
            `\n「${t}」已达到标准，但用户在看板上尚未看到任何结果。请先用 board_result 提交一版（尚未完成时填写 finished: false），再继续该步骤。`,
          );
      }
      if (s.due) {
        const t = s.due;
        s.due = null;
        return halt('\n' + t);
      }
      return {};
    }
    const N = HOST.now(b, a, k0),
      sig = (L) => L.join('|');
    if (ev === 'prompt') return N.news || N.notes ? add(give()) : {};
    if (ev === 'back')
      return x.source === 'clear'
        ? add(`在上一段对话中，你在看板「${IX.boards[b].name}」中的称呼为「${name}」。如需继续，请先调用 board_open。`)
        : add(
            `上下文刚被压缩。你在看板「${IX.boards[b].name}」中的称呼为「${name}」，请依据以下内容继续：\n\n${HOST.brief(b, a)}`,
          );
    if (ev === 'work') {
      s.n = (s.n || 0) + 1;
      s.sentN = (s.sentN || 0) + 1;
      if (!s.deaf && seen < top) {
        const r = HOST.tail(b, a, seen, [], { dry: true });
        if (r.todo || r.notes) {
          s.sent = r.k;
          s.sentN = 0;
          s.sentAt = now;
          return add(r.text);
        }
      }
      const idle = now - Math.max(s.said || 0, s.nag || 0),
        m = Math.round((now - (s.said || s.since)) / MIN),
        d = N.doing[0];
      if (idle < NAG * 2 ** Math.min(3, s.nags || 0) || s.n < 4) return {};
      s.nag = now;
      s.nags = (s.nags || 0) + 1;
      const t = d
        ? `「${d.name}」(${d.id}) 停留在“${d.step}”，已 ${m} 分钟未更新，用户无法了解进度。请用 board_update 说明当前步骤（step）与当前数据（note）。${N.lag || '如实际步骤与计划不一致，请更新 steps。'}如已达到标准，请先用 board_result 提交。`
        : N.next
          ? `你正在执行操作，但看板上没有进行中的任务。请用 board_update 将当前任务标为 doing；如均不对应，请用 board_plan 新增一项。`
          : `你的任务在看板上均已标为完成，但你仍在执行操作。如为修改原有任务，请用 board_update 重新打开（status: "doing"）；如为新任务，请用 board_plan 新增一项。`;
      if (s.deaf || s.nags > 1) {
        s.due = t;
        return {};
      }
      return add(t);
    }
    if (ev === 'stop') {
      if (N.news || N.near) return { decision: 'block', reason: '看板：请暂缓结束。' + give() };
      if (/^true$/i.test(String(x.again))) return {}; // 他新说的话每次都拦，没收好的只提醒一次
      const W = [...waits].some((w) => w.b === b && w.a === a),
        busy = /[{[]\s*[{"]/.test(String(x.busy || '')) || /shell|subagent|monitor|workflow/.test(String(x.busy || '')),
        L = [];
      for (const t of N.say)
        L.push(`${t.by}${t.on ? `在「${t.on}」上` : ''}的留言“${t.text}”尚未回复：board_reply to: "${t.id}"`);
      if (!busy)
        for (const d of N.doing)
          L.push(
            `「${d.name}」(${d.id}) 仍标为进行中：已完成则标为 done 并写明达成的结果；未完成则在 note 中说明当前步骤与剩余内容`,
          );
      if (!busy && !N.doing.length && N.done && !N.made)
        L.push('任务已完成但尚未提交结果：请用 board_result 提交，最重要的一句在前');
      if (N.asks.length && !W) L.push(`${N.asks.join('、')}仍待用户决策：请调用 board_wait 等待，得到答复后即可继续`);
      if (!L.length || s.sig === sig(L)) return {};
      s.sig = sig(L);
      return {
        decision: 'block',
        reason: `看板内容尚未更新完整，请处理后再结束：\n${L.slice(0, 5)
          .map((t) => '- ' + t)
          .join('\n')}`,
      };
    }
    return {};
  }

  /* ---------- 网址 ---------- */
  const body = (req) =>
    new Promise((res, rej) => {
      let n = 0;
      const L = [];
      req.on('data', (d) => {
        n += d.length;
        if (n > 24e6) {
          rej(new Error('内容过大'));
          req.destroy();
        } else L.push(d);
      });
      req.on('end', () => {
        try {
          res(L.length ? JSON.parse(Buffer.concat(L).toString('utf8')) : {});
        } catch (e) {
          rej(e);
        }
      });
      req.on('error', rej);
    });
  const send = (res, code, v, type = 'application/json; charset=utf-8', more = {}) => {
    const d = typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v);
    res.writeHead(code, {
      'Content-Type': type,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...more,
    });
    res.end(d);
  };
  const server = http.createServer(async (req, res) => {
    try {
      const host = String(req.headers.host || '').replace(/:\d+$/, ''),
        u = new URL(req.url, 'http://x'),
        p = u.pathname;
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(host))
        return send(res, 403, '仅允许在本机访问', 'text/plain; charset=utf-8'); // 别的网站把域名指到本机来，也进不来
      const from1 = req.headers.origin;
      if (from1 && !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(from1))
        return send(res, 403, '来源不受信任', 'text/plain; charset=utf-8');
      if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
        const h = fs
          .readFileSync(path.join(ROOT, 'demo.html'), 'utf8')
          .replace(
            '<head>',
            `<head><script>window.BOARD_LIVE=${JSON.stringify({ k: token, home: HOME.replace(os.homedir(), '~'), run: `node "${path.join(HERE, 'board.mjs')}"` }).replace(/</g, '\\u003c')}</script>`,
          );
        return send(res, 200, h, 'text/html; charset=utf-8', { 'X-Frame-Options': 'DENY' });
      }
      if (p === '/hello') return send(res, 200, { app: 'agent-board', ver, built, pid: process.pid });
      if ((req.headers['x-board-key'] || u.searchParams.get('k')) !== token)
        return send(res, 401, { error: '密钥无效' });
      if (p === '/api/state') {
        const logs = {};
        for (const id in IX.boards) if (!IX.boards[id].gone) logs[id] = HOST.log(id);
        return send(res, 200, { ver, index: pub(), me: ME, logs, on: onMap() });
      }
      if (p === '/api/log')
        return send(res, 200, { log: HOST.log(u.searchParams.get('b'), +u.searchParams.get('from') || 0) });
      if (p === '/api/stream') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Accel-Buffering': 'no',
        });
        res.write(
          `data: ${JSON.stringify({
            t: 'hi',
            ver,
            rev: IX.rev,
            n: Object.fromEntries(
              Object.values(IX.boards)
                .filter((b) => !b.gone)
                .map((b) => [b.id, HOST.size(b.id)]),
            ),
            on: onMap(),
          })}\n\n`,
        );
        const c = { res, id: u.searchParams.get('id') };
        clients.add(c);
        req.on('close', () => clients.delete(c));
        return;
      }
      if (p === '/api/emit' && req.method === 'POST') {
        const x = await body(req);
        if (!IX.boards[x.b]) return send(res, 404, { error: '不存在此看板' });
        const at = HOST.size(x.b),
          me = [...clients].find((c) => c.id === x.id) || null;
        from = me;
        let i = at - 1;
        try {
          for (const e of x.events || []) if (e && ['user', 'board'].includes(e.by)) i = HOST.emit(x.b, e);
        } finally {
          from = null;
        }
        return send(res, 200, { ok: at === x.at, at, i });
      } // 页面上只有你和看板自己会动，冒充不了 agent
      if (p === '/api/index' && req.method === 'PUT') {
        const x = await body(req),
          known = new Set(x.known || []),
          P0 = IX.projects;
        for (const b of x.boards || []) {
          const o = IX.boards[b.id];
          if (o && b.name !== o.name) delete o.auto;
          if (!o) {
            if (/^[\w-]{1,40}$/.test(b.id)) {
              IX.boards[b.id] = {
                id: b.id,
                name: b.name,
                icon: b.icon || null,
                agents: b.agents || [],
                dir: null,
                made: Date.now(),
              };
              HOST.board(IX.boards[b.id], []);
            }
            continue;
          }
          o.name = b.name;
          o.icon = b.icon || null;
          delete o.gone;
          const keep = o.agents.filter(
              (a) => !known.has(b.id + '/' + a.id) && !(b.agents || []).some((y) => y.id === a.id),
            ),
            A = [...(b.agents || []).map((a) => ({ ...(o.agents.find((y) => y.id === a.id) || {}), ...a })), ...keep];
          if (JSON.stringify(A) !== JSON.stringify(o.agents)) {
            o.agents = A;
            HOST.agents(b.id, A);
          }
        }
        const placed = new Set((x.projects || []).flatMap((p) => p.boards)),
          away = new Set((x.shelf || []).map((r) => r[0]));
        for (const id of known) if (IX.boards[id] && !placed.has(id) && !away.has(id)) IX.boards[id].gone = Date.now();
        IX.projects = (x.projects || []).map((p) => {
          const o = P0.find((y) => y.id === p.id) || {};
          return {
            ...o,
            id: p.id,
            name: p.name,
            color: p.color,
            icon: p.icon || null,
            boards: [
              ...p.boards.filter((id) => IX.boards[id]),
              ...(o.boards || []).filter((id) => IX.boards[id] && !known.has(id) && !placed.has(id)),
            ],
          };
        });
        for (const o of P0) if (!known.has(o.id) && !IX.projects.some((p) => p.id === o.id)) IX.projects.push(o);
        IX.shelf = x.shelf || [];
        HOST.projects(IX.projects);
        saveIX();
        tellIX([...clients].find((c) => c.id === x.id));
        return send(res, 200, { rev: IX.rev });
      }
      if (p === '/api/me' && req.method === 'PUT') {
        const x = await body(req);
        Object.assign(ME, x);
        saveME();
        return send(res, 200, { ok: 1 });
      }
      if (p === '/api/media' && req.method === 'POST') {
        if (req.headers['x-board-key'] !== token) return send(res, 401, { error: '密钥无效' });
        try {
          return send(
            res,
            200,
            await MEDIA.save(req, {
              b: u.searchParams.get('b'),
              name: u.searchParams.get('name'),
              type: u.searchParams.get('type') || req.headers['content-type'],
            }),
          );
        } catch (e) {
          if (!e.status && (req.destroyed || res.destroyed)) return;
          return send(res, e.status || 500, { error: e.status ? e.message : '保存失败' });
        }
      }
      if (p === '/api/media') {
        if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, { error: '不支持此操作' });
        return MEDIA.serve(req, res, u.searchParams.get('b'), u.searchParams.get('f'))
          ? undefined
          : send(res, 404, { error: '文件不存在' });
      }
      if (p === '/api/file') {
        const b = IX.boards[u.searchParams.get('b')],
          c = b && HOST.log(b.id).length && HOST.card(b.id, u.searchParams.get('c')),
          f = c && (c.paths || [])[+u.searchParams.get('i')],
          q = f && b.dir && found(b, f);
        if (!q) return send(res, 404, { error: '文件不存在' });
        const ext = path.extname(q).slice(1).toLowerCase(),
          size = fs.statSync(q).size;
        if (size > 4e6)
          return send(res, 413, { error: `文件大小为 ${(size / 1e6).toFixed(1)} MB，请在文件夹中打开`, path: q });
        if (TYPE[ext])
          return send(res, 200, fs.readFileSync(q), TYPE[ext], {
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          });
        const t = fs.readFileSync(q);
        return t.includes(0)
          ? send(res, 415, { error: '页面不支持预览此类文件，请在文件夹中打开', path: q })
          : send(
              res,
              200,
              /^html?$/.test(ext)
                ? withCss(t.toString('utf8'), (h) => inside(b.dir, path.resolve(path.dirname(q), h)))
                : t,
              'text/plain; charset=utf-8',
            );
      }
      if (p === '/api/open' && req.method === 'POST') {
        const x = await body(req),
          b = IX.boards[x.b],
          c = b && x.c && HOST.card(b.id, x.c),
          f = c && (c.paths || [])[+x.i],
          q = x.f ? MEDIA.find(x.b, x.f) : f && b.dir && found(b, f),
          show = x.how === 'show';
        if (!q) return send(res, 404, { error: '文件不存在' });
        if (!show && !HOST.readable.test(q))
          return send(res, 403, { error: '不支持直接打开此类文件，请在文件夹中查看' });
        const [cmd, args] =
          process.platform === 'darwin'
            ? ['open', show ? ['-R', q] : [q]]
            : process.platform === 'win32'
              ? ['explorer', [show ? '/select,' + q : q]]
              : ['xdg-open', [show ? path.dirname(q) : q]];
        spawn(cmd, args, { detached: true, stdio: 'ignore' })
          .on('error', () => {})
          .unref();
        return send(res, 200, { ok: 1 });
      } // 只开文稿、表格、图、网页，不会去运行程序
      if (p === '/agent/hello' && req.method === 'POST') {
        const x = await body(req),
          s = sess.get(x.sid) || { id: x.sid, as: {}, since: Date.now() };
        Object.assign(s, {
          dir: x.dir,
          root: x.root || x.dir,
          cwd: x.cwd,
          client: x.client || '',
          label: x.label || LABEL[x.client] || x.client || '助手',
          hold: x.hold || 50e3,
          on: s.on || 0,
        });
        if (x.seat && !Object.keys(s.as).length) {
          for (const [n, v] of Object.entries(x.seat.as || {}))
            if (IX.boards[v.board] && IX.boards[v.board].agents.some((y) => y.id === v.agent)) s.as[n] = v;
          s.me = s.as[x.seat.me] ? x.seat.me : Object.keys(s.as)[0];
          s.said = Date.now();
        }
        sess.set(x.sid, s);
        return send(res, 200, { ok: 1, ver });
      }
      if (p === '/agent/alive') {
        const s = sess.get(u.searchParams.get('sid'));
        if (!s) return send(res, 404, { error: '不存在此会话' });
        s.on = (s.on || 0) + 1;
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.write('.');
        const t = setInterval(() => res.write('.'), 20e3);
        req.on('close', () => {
          clearInterval(t);
          s.on--;
          s.left = Date.now();
          if (!s.on) tellOn();
        });
        tellOn();
        return;
      }
      if (p === '/agent/call' && req.method === 'POST') {
        const x = await body(req),
          s = sess.get(x.sid);
        if (!s) return send(res, 404, { error: '不存在此会话' });
        let shut = false;
        res.on('close', () => {
          shut = !res.writableEnded;
        });
        const r = await call(s, x.tool, x.args || {}, () => shut);
        if (process.env.BOARD_TRACE) {
          try {
            fs.appendFileSync(
              file('trace.jsonl'),
              JSON.stringify({
                t: Date.now(),
                sid: s.id,
                me: s.me,
                client: s.client,
                tool: x.tool,
                args: x.args,
                text: r.text,
                err: !!r.isError,
              }) + '\n',
            );
          } catch (e) {
            /* 只是留个底 */
          }
        }
        return shut ? undefined : send(res, 200, { ...r, seat: { as: s.as, me: s.me } });
      }
      if (p === '/agent/peek' && req.method === 'POST') {
        const x = await body(req),
          s = sess.get(x.sid);
        if (!s) return send(res, 404, { error: '不存在此会话' });
        s.hooked = true;
        const r = peek(s, x.args || {});
        if (process.env.BOARD_TRACE && Object.keys(r).length) {
          try {
            fs.appendFileSync(
              file('trace.jsonl'),
              JSON.stringify({
                t: Date.now(),
                sid: s.id,
                me: s.me,
                client: s.client,
                tool: '（钩子）' + (x.args || {}).event,
                args: {},
                text:
                  r.reason || r.hookSpecificOutput.permissionDecisionReason || r.hookSpecificOutput.additionalContext,
              }) + '\n',
            );
          } catch (e) {
            /* 只是留个底 */
          }
        }
        return send(res, 200, r);
      }
      if (process.env.BOARD_TEST && p === '/api/test' && req.method === 'POST') {
        const x = await body(req);
        return send(res, 200, x.do === 'view' ? HOST.view(x.b) : { r: HOST.user(x.b, x.do, x) });
      }
      if (p === '/api/quit' && req.method === 'POST') {
        send(res, 200, { ok: 1 });
        say('服务停止');
        flush();
        setTimeout(() => process.exit(0), 80);
        return;
      }
      send(res, 404, { error: '地址不存在' });
    } catch (e) {
      say('出错', req.url, e.stack || e);
      if (!res.headersSent) send(res, 500, { error: String(e.message || e) });
      else res.end();
    }
  });
  server.requestTimeout = 0;
  server.headersTimeout = 60e3;
  server.keepAliveTimeout = 75e3;
  setInterval(() => {
    for (const id in IX.boards)
      if (!IX.boards[id].gone) {
        try {
          HOST.quiet(
            id,
            (a) => who(id, a).length > 0,
            (a) => (AT[id] || {})[a + '@'] || 0,
            +(process.env.BOARD_QUIET_MIN || 12) * MIN,
          );
        } catch (e) {
          say('状态检查出错', e.message);
        }
      }
    for (const c of clients) c.res.write(': \n\n');
  }, 15e3).unref();
  const tidy = () => {
    try {
      MEDIA.sweep();
    } catch (e) {
      say('清理附件出错', e.message);
    }
  };
  setTimeout(tidy, 3e3).unref();
  setInterval(tidy, 24 * 60 * MIN).unref();
  HOST.online = (a) => {
    const b = HOST.cur();
    return who(b, a).length > 0;
  };
  await new Promise((ok, no) => {
    server.once('error', no);
    server.listen(PORT, '127.0.0.1', ok);
  });
  writeJSON(file('daemon.json'), { port: PORT, pid: process.pid, token, ver });
  say('看板服务已启动', `http://127.0.0.1:${PORT}/`, '数据位置', HOME);
  for (const k of ['SIGTERM', 'SIGINT'])
    process.on(k, () => {
      flush();
      process.exit(0);
    });
  return { server, HOST, IX };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  serve({ quiet: process.argv.includes('--quiet') }).catch((e) => {
    if (e.code === 'EADDRINUSE') process.exit(0);
    console.error(e);
    process.exit(1);
  }); // 已经有一个开着，就不用再开
