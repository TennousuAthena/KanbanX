#!/usr/bin/env node
/* =========================================================
   看板 MCP。
   node board.mjs          agent 用的：走标准输入输出说 MCP，看板服务没开就顺手打开
   node board.mjs open     打开页面
   node board.mjs serve [--quiet]   只开服务，默认日志打在屏幕上
   node board.mjs status | restart | stop
   node board.mjs install magpie | claude | codex | opencode | cursor | hooks   接入客户端；uninstall 移除
   node board.mjs hooks [名称 | codex]    打印钩子设置
   MCP 两代写法都认：2026-07-28 那版（不握手，每次自带身份），和更早要先 initialize 的
   ========================================================= */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TOOLS, INSTRUCTIONS } from './tools.mjs';
import { serve, versionOf, builtOf, defaultHome } from './daemon.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)),
  HOME = defaultHome(),
  PORT = +(process.env.BOARD_PORT || 4517),
  URL0 = `http://127.0.0.1:${PORT}`,
  VERSION = '1.0.0',
  cmd = process.argv[2] || '';
const key = () => {
    try {
      return JSON.parse(fs.readFileSync(path.join(HOME, 'daemon.json'), 'utf8')).token;
    } catch (e) {
      return '';
    }
  },
  wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hello = async () => {
  try {
    const r = await fetch(URL0 + '/hello', { signal: AbortSignal.timeout(1500) });
    const j = await r.json();
    return j.app === 'agent-board' ? j : null;
  } catch (e) {
    return null;
  }
};
const post = (p, v, o = {}) =>
  fetch(URL0 + p, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Board-Key': key() },
    body: JSON.stringify(v),
    ...o,
  });
/* 服务没开就开一个；开着的是旧的，就换成新的。看板都在盘上，换的时候不会丢 */
/* 钩子：agent 埋头干活时，用户的话也送得到；太久没报会提醒，没收好不让收工。走的是同一条 MCP 连接，知道是谁。Claude Code 和 Codex 都认这种写法，只是“做完一批”的名字不同 */
export const hooksFor = (server = 'board', client = 'claude') => {
  const cx = client === 'codex',
    h = (event, more = {}) => ({
      hooks: [
        {
          type: 'mcp_tool',
          server,
          tool: 'board_peek',
          input: { event, ...more },
          timeout: 5,
          ...(cx ? {} : { onFailure: 'continue' }),
        },
      ],
    }),
    who = cx ? {} : { agent: '${agent_id}' },
    busy = cx ? {} : { busy: '${background_tasks}' },
    not = cx ? {} : { matcher: '^(?!mcp__.*board|ToolSearch).*' },
    tn = cx ? { tool: '${tool_name}' } : {}; // Codex 的匹配不支持“除了谁”，把工具名带过去，那边再认
  return {
    UserPromptSubmit: [h('prompt')],
    PreToolUse: [{ ...not, ...h('pre', { ...who, ...tn }) }],
    ...(cx ? { PostToolUse: [h('work', { as: 'PostToolUse', ...tn })] } : { PostToolBatch: [h('work', who)] }),
    SessionStart: [{ matcher: 'compact|clear', ...h('back', { source: '${source}' }) }],
    Stop: [h('stop', { again: '${stop_hook_active}', ...busy })],
  };
};
const stopDaemon = async () => {
  const h = await hello();
  if (!h) return null;
  const oldPid = h.pid;
  try {
    await post('/api/quit', {});
  } catch (e) {
    /* 它自己退了 */
  }
  for (let i = 0; i < 40; i++) {
    await wait(100);
    const cur = await hello();
    if (!cur || cur.pid !== oldPid) return cur;
  }
  return await hello();
};
let starting = null;
const ensure = () =>
  starting ||
  (starting = (async () => {
    const want = versionOf();
    let h = await hello();
    if (h && h.ver !== want && builtOf() > (h.built || 0) && !process.env.BOARD_KEEP) h = await stopDaemon();
    if (!h) {
      const p = spawn(process.execPath, [path.join(HERE, 'daemon.mjs')], {
        detached: true,
        stdio: 'ignore',
        env: { ...process.env, BOARD_HOME: HOME, BOARD_PORT: String(PORT) },
        cwd: os.homedir(),
      });
      p.unref();
      for (let i = 0; i < 80; i++) {
        await wait(100);
        h = await hello();
        if (h) break;
      }
    }
    if (!h) throw new Error(`看板服务启动失败，端口 ${PORT} 可能已被其他程序占用`);
    return h;
  })().finally(() => {
    starting = null;
  }));

const isMain = (() => {
  try {
    return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch (e) {
    return false;
  }
})();

if (!isMain) {
  /* 作为模块导入（如测试 hooksFor），不启动命令 */
} else if (cmd === 'serve') {
  await serve({ quiet: process.argv.includes('--quiet') });
} else if (cmd === 'open') {
  await ensure();
  const u = URL0 + '/';
  console.log(u);
  if (process.platform === 'darwin') spawn('open', [u], { detached: true, stdio: 'ignore' }).unref();
  else if (process.platform === 'win32')
    spawn('cmd', ['/c', 'start', '', u], { detached: true, stdio: 'ignore' }).unref();
  else spawn('xdg-open', [u], { detached: true, stdio: 'ignore' }).unref();
} else if (cmd === 'status') {
  const h = await hello();
  console.log(h ? `运行中：${URL0}/  （进程 ${h.pid}，数据保存在 ${HOME}）` : '未启动');
} else if (cmd === 'restart') {
  await stopDaemon();
  const h = await ensure();
  console.log(`已重启：${URL0}/  （进程 ${h.pid}）`);
} else if (cmd === 'stop') {
  if (await hello()) {
    await stopDaemon();
    console.log('已停止');
  } else console.log('服务未在运行');
} else if (cmd === 'install' || cmd === 'uninstall') {
  const { install } = await import('./install.mjs');
  try {
    install(process.argv[3] || '', {
      root: path.dirname(HERE),
      script: path.join(HERE, 'board.mjs'),
      hooksFor,
      off: cmd === 'uninstall',
      extra: process.argv.slice(4),
    });
  } catch (e) {
    console.log(e.message);
    process.exit(1);
  }
} else if (cmd === 'hooks')
  console.log(
    JSON.stringify(
      { hooks: process.argv[3] === 'codex' ? hooksFor('board', 'codex') : hooksFor(process.argv[3] || 'board') },
      null,
      2,
    ),
  );
else if (cmd && cmd !== 'mcp') {
  console.log(
    '用法：node board.mjs [open | serve | status | restart | stop | install | uninstall | hooks]，不带参数时作为 agent 使用的 MCP 运行',
  );
  process.exit(1);
} else mcp();

/* ---------- MCP ---------- */
function mcp() {
  const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'],
    MODERN = '2026-07-28',
    M = 'io.modelcontextprotocol/',
    sid = crypto.randomUUID(),
    cwd = process.env.BOARD_DIR || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  /* 同一个仓库里不管在哪个子文件夹、哪个工作副本（worktree）开工，都是同一个项目。root 是这个副本自己的位置，找文件用 */
  const git = (...a) => {
      try {
        return execFileSync('git', ['rev-parse', ...a], { cwd, stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 })
          .toString()
          .trim();
      } catch (e) {
        return '';
      }
    },
    root = git('--show-toplevel') || cwd,
    main = git('--path-format=absolute', '--git-common-dir'),
    dir = /[\\/]\.git$/.test(main) ? path.dirname(main) : root;
  const info = { name: 'board', title: '看板', version: VERSION },
    out = (m) => process.stdout.write(JSON.stringify(m) + '\n'),
    live = new Map();
  let client = '',
    alive = null,
    known = '',
    seat = null; // seat：坐在哪块看板的哪条线，服务重启后靠它回到原位
  /* 告诉服务我是谁；这条线一断，页面上就知道这个 agent 走了 */
  const join = async () => {
    const h = await ensure();
    if (alive && known === h.pid + client) return;
    const cc = client === 'claude-code',
      hold = process.env.BOARD_HOLD
        ? +process.env.BOARD_HOLD * 1000
        : cc
          ? process.env.CLAUDE_CODE_ENTRYPOINT === 'cli'
            ? 23 * 3600e3
            : 30 * 60e3
          : 50e3; // Claude Code 会把等久了的调用挪到后台，用户一回话它就醒；别的客户端等一分钟就会放弃
    const r = await post('/agent/hello', {
      sid,
      dir,
      root,
      cwd,
      client,
      label: process.env.BOARD_LABEL || '',
      hold,
      seat,
    });
    if (!r.ok) throw new Error('无法连接看板服务');
    if (alive) alive.abort();
    const ctl = (alive = new AbortController());
    known = h.pid + client;
    fetch(`${URL0}/agent/alive?sid=${sid}&k=${encodeURIComponent(key())}`, { signal: ctl.signal })
      .then(async (r) => {
        for await (const _ of r.body) {
          /* 只为了知道还连着 */
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive === ctl) alive = null;
      });
  };
  async function call(id, p, modern) {
    const ctl = new AbortController();
    live.set(id, ctl);
    const tok = p._meta && p._meta.progressToken;
    let n = 0;
    const t =
      tok !== undefined &&
      setInterval(
        () =>
          out({
            jsonrpc: '2.0',
            method: 'notifications/progress',
            params: { progressToken: tok, progress: ++n, message: '正在等待用户回复' },
          }),
        15e3,
      );
    try {
      if (p.name === 'board_peek') {
        let v = {};
        try {
          await join();
          const r = await post('/agent/peek', { sid, args: p.arguments || {} }, { signal: AbortSignal.timeout(4000) });
          if (r.ok) v = await r.json();
          else known = '';
        } catch (e) {
          /* 看不了就算了，别耽误干活 */
        }
        return { result: { content: [{ type: 'text', text: JSON.stringify(v) }] } };
      } // 不列出来，只给钩子用
      if (!TOOLS.some((x) => x.name === p.name)) return { error: { code: -32602, message: '不存在此工具：' + p.name } };
      let r;
      for (let i = 0; ; i++) {
        try {
          await join();
          r = await post('/agent/call', { sid, tool: p.name, args: p.arguments || {} }, { signal: ctl.signal });
          if (r.status === 404 && i < 2) {
            known = '';
            continue;
          }
          break;
        } catch (e) {
          if (ctl.signal.aborted || i >= 2) throw e;
          known = '';
          await wait(400);
        }
      } // 服务刚好重启：重新报个到再来一次
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      if (j.seat) seat = j.seat;
      return {
        result: {
          content: Array.isArray(j.content) && j.content.length ? j.content : [{ type: 'text', text: j.text || '' }],
          ...(j.isError ? { isError: true } : {}),
        },
      }; // 便签里有图时，图和字一起原样交给它
    } catch (e) {
      return ctl.signal.aborted
        ? null
        : {
            result: {
              content: [{ type: 'text', text: `无法连接看板：${e.message}。请继续执行任务，稍后再更新。` }],
              isError: true,
            },
          };
    } finally {
      clearInterval(t);
      live.delete(id);
    }
  }
  async function handle(m) {
    if (!m || m.jsonrpc !== '2.0' || !m.method) return;
    const { id, method, params: p = {} } = m,
      meta = p._meta || {},
      ver = meta[M + 'protocolVersion'],
      modern = !!ver,
      back = (r) => {
        if (id !== undefined && r)
          out({
            jsonrpc: '2.0',
            id,
            ...(r.result && modern
              ? {
                  result: {
                    resultType: 'complete',
                    ...r.result,
                    _meta: { [M + 'serverInfo']: info, ...(r.result._meta || {}) },
                  },
                }
              : r),
          });
      },
      fresh = { ttlMs: 3600e3, cacheScope: 'public' };
    if (meta[M + 'clientInfo']) client = meta[M + 'clientInfo'].name || client;
    if (modern && ver !== MODERN)
      return back({
        error: {
          code: -32022,
          message: 'Unsupported protocol version',
          data: { supported: [MODERN, ...LEGACY], requested: ver },
        },
      });
    switch (method) {
      case 'initialize':
        client = (p.clientInfo || {}).name || client;
        return back({
          result: {
            protocolVersion: LEGACY.includes(p.protocolVersion) ? p.protocolVersion : LEGACY[0],
            capabilities: { tools: {} },
            serverInfo: info,
            instructions: INSTRUCTIONS,
          },
        });
      case 'server/discover':
        return back({
          result: {
            supportedVersions: [MODERN, ...LEGACY],
            capabilities: { tools: {} },
            instructions: INSTRUCTIONS,
            ...fresh,
          },
        });
      case 'tools/list':
        return back({ result: { tools: TOOLS, ...(modern ? fresh : {}) } });
      case 'tools/call':
        return back(await call(id, p, modern));
      case 'ping':
        return back({ result: {} });
      case 'resources/list':
        return back({ result: { resources: [], ...(modern ? fresh : {}) } });
      case 'resources/templates/list':
        return back({ result: { resourceTemplates: [], ...(modern ? fresh : {}) } });
      case 'prompts/list':
        return back({ result: { prompts: [], ...(modern ? fresh : {}) } });
      case 'notifications/cancelled': {
        const c = live.get(p.requestId);
        if (c) c.abort();
        return;
      }
      default:
        if (id !== undefined) back({ error: { code: -32601, message: 'Method not found: ' + method } });
    }
  }
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const l = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!l) continue;
      let m;
      try {
        m = JSON.parse(l);
      } catch (e) {
        out({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
        continue;
      }
      for (const x of Array.isArray(m) ? m : [m])
        handle(x).catch((e) => {
          process.stderr.write(String(e.stack || e) + '\n');
          if (x.id !== undefined) out({ jsonrpc: '2.0', id: x.id, error: { code: -32603, message: e.message } });
        });
    }
  });
  process.stdin.on('end', () => process.exit(0));
  process.stdout.on('error', () => process.exit(0));
  for (const k of ['SIGTERM', 'SIGINT']) process.on(k, () => process.exit(0));
}
