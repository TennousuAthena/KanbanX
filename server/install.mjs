/* 接入各个客户端或 magpie。改配置文件前留一份备份，只增删看板自己的那一段 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

/* node 的路径尽量取不带版本号的软链，避免升级 Node 后失效 */
export function nodePath(execPath = process.execPath, envPath = process.env.PATH || '', platform = process.platform) {
  let me;
  try {
    me = fs.realpathSync(execPath);
  } catch (e) {
    return execPath;
  }
  const bin = platform === 'win32' ? 'node.exe' : 'node';
  for (const d of envPath.split(path.delimiter).filter(Boolean)) {
    const f = path.join(d, bin);
    try {
      if (fs.realpathSync(f) === me) return f;
    } catch (e) {
      /* 这里没有 */
    }
  }
  return execPath;
}

const defaultRun = (cmd, args, optional = false) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.error) {
    if (optional) return { ok: false, out: '', missing: true };
    throw new Error(`未找到 ${cmd}，请先安装`);
  }
  return { ok: r.status === 0, out: ((r.stdout || '') + (r.stderr || '')).trim(), missing: false };
};

const boardEnv = (env) => {
  const out = {};
  if (env.BOARD_HOME) out.BOARD_HOME = env.BOARD_HOME;
  if (env.BOARD_PORT) out.BOARD_PORT = String(env.BOARD_PORT);
  return out;
};

/* 读一份 JSON 配置，改完写回去。读不懂（比如带注释）就不动它，把要加的打印出来 */
function edit(file, fn, tip, off, { homedir, say }) {
  const tilde = (f) => (f.startsWith(homedir) ? '~' + f.slice(homedir.length) : f);
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  let j;
  try {
    j = old.trim() ? JSON.parse(old) : {};
  } catch (e) {
    say(`${tilde(file)} 的内容无法解析，未作修改。请手动添加以下内容：\n${JSON.stringify(tip, null, 2)}`);
    return false;
  }
  const was = JSON.stringify(j);
  fn(j);
  if (JSON.stringify(j) === was) return true;
  const bak = file + '.安装看板前备份';
  if (old && !off) fs.writeFileSync(bak, old);
  if (off && fs.existsSync(bak)) {
    try {
      if (JSON.stringify(JSON.parse(fs.readFileSync(bak, 'utf8'))) === JSON.stringify(j)) fs.rmSync(bak);
    } catch (e) {
      /* 留着 */
    }
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(j, null, 2) + '\n');
  say(`已修改 ${tilde(file)}${old && !off ? `，原文件已备份至同一目录（${path.basename(file)}.安装看板前备份）` : ''}`);
  return true;
}

const mine = (g) => JSON.stringify(g).includes('"board_peek"'); // 钩子里哪几段是我们的
export function hooksIn(j, add) {
  j.hooks = j.hooks || {};
  for (const k in j.hooks) {
    j.hooks[k] = j.hooks[k].filter((g) => !mine(g));
    if (!j.hooks[k].length) delete j.hooks[k];
  }
  if (add) for (const k in add) j.hooks[k] = [...(j.hooks[k] || []), ...add[k]];
  if (!Object.keys(j.hooks).length) delete j.hooks;
}

const cleanLegacyClaudePlugin = (run) => {
  run('claude', ['plugin', 'uninstall', 'board@agent-board'], true);
  run('claude', ['plugin', 'marketplace', 'remove', 'agent-board'], true);
};

export const WHO = ['magpie', 'claude', 'codex', 'opencode', 'cursor', 'hooks'];

export function install(
  who,
  {
    script,
    hooksFor,
    off = false,
    extra = [],
    homedir = os.homedir(),
    env = process.env,
    node = nodePath(),
    run = defaultRun,
    say = (t) => console.log(t),
  },
) {
  const bEnv = boardEnv(env),
    claudeDir = env.CLAUDE_CONFIG_DIR || path.join(homedir, '.claude'),
    cc = env.CLAUDE_SETTINGS || path.join(claudeDir, 'settings.json'),
    cxDir = env.CODEX_HOME || path.join(homedir, '.codex'),
    cx = path.join(cxDir, 'hooks.json'),
    oc = path.join(env.XDG_CONFIG_HOME || path.join(homedir, '.config'), 'opencode', 'opencode.json'),
    cu = path.join(homedir, '.cursor', 'mcp.json'),
    io = { homedir, say };

  const setHooks = (client, server = 'board') => {
    const file = client === 'codex' ? cx : cc;
    if (off && !fs.existsSync(file)) return false;
    const h = hooksFor(server, client);
    return edit(file, (j) => hooksIn(j, off ? null : h), { hooks: h }, off, io);
  };

  if (who === 'magpie') {
    if (off) {
      const a = run('magpie', ['library', 'mcp', 'rm', 'board'], true);
      if (a.missing) throw new Error('未找到 magpie，请先安装');
      setHooks('claude');
      setHooks('codex');
      return say('已从 magpie 中移除看板 MCP，并清理对应的执行中钩子');
    }
    const noHooks = extra.includes('--no-hooks');
    const rawAgents = extra.find((x) => !x.startsWith('--'));
    let agents = rawAgents
      ? rawAgents
          .replace(/^agents=/, '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    if (!agents.length) {
      // magpie library mcp add 省略 agents= 时默认不分配给任何 agent；自动勾选本机已安装的常用客户端
      if (fs.existsSync(claudeDir)) agents.push('claude');
      if (fs.existsSync(cxDir)) agents.push('codex');
      if (fs.existsSync(path.dirname(oc))) agents.push('opencode');
      if (fs.existsSync(path.dirname(cu))) agents.push('cursor');
    }
    const probe = run('magpie', ['library', 'mcp', 'rm', 'board'], true);
    if (probe.missing) throw new Error('未找到 magpie，请先安装');
    const addArgs = [
      'library',
      'mcp',
      'add',
      'board',
      node,
      script,
      'call-timeout=120',
      '--local',
      ...(agents.length ? [`agents=${agents.join(',')}`] : []),
      ...Object.entries(bEnv).map(([k, v]) => `env=${k}=${v}`),
    ];
    const a = run('magpie', addArgs);
    if (!a.ok) throw new Error(a.out || '向 magpie 添加 board MCP 失败');
    const b = run('magpie', ['library', 'mcp', 'router', 'board', 'direct']);
    if (!b.ok) throw new Error(b.out || '设置 magpie router direct 失败');
    run('magpie', ['library', 'mcp', 'local', 'board', 'on'], true);

    const hooked = [];
    if (!noHooks) {
      const wantClaude = agents.includes('claude'),
        wantCodex = agents.includes('codex');
      if (wantClaude && fs.existsSync(claudeDir)) {
        cleanLegacyClaudePlugin(run); // 避免同时存在插件版与 magpie 版两份看板 MCP
        if (setHooks('claude')) hooked.push('Claude Code');
      }
      if (wantCodex && fs.existsSync(cxDir)) {
        if (setHooks('codex')) hooked.push('Codex');
      }
    }
    const scope = agents.length ? agents.join('、') : '尚未分配（请在 magpie 中勾选要启用的 agent）';
    const notes = [`已通过 magpie 接入看板（仅本机生效、直连模式，分发范围：${scope}）。`];
    if (hooked.length) notes.push(`已同时配置执行中钩子：${hooked.join('、')}。`);
    if (hooked.includes('Codex')) notes.push('Codex 首次启动时需输入 /hooks 确认启用钩子。');
    if (noHooks) notes.push('已跳过钩子配置；后续可用 install hooks 补充。');
    notes.push('如需调整生效范围，运行 magpie library mcp agents board <agent列表> 或在 magpie 界面修改。');
    return say(notes.join('\n'));
  }

  if (who === 'claude') {
    if (off) {
      run('claude', ['mcp', 'remove', '--scope', 'user', 'board'], true);
      cleanLegacyClaudePlugin(run);
      setHooks('claude');
      return say('已从 Claude Code 中卸载');
    }
    cleanLegacyClaudePlugin(run); // 兼容旧版插件安装：移除副本，改为直连 MCP + 钩子
    run('claude', ['mcp', 'remove', '--scope', 'user', 'board'], true);
    const args = [
      'mcp',
      'add',
      '--scope',
      'user',
      'board',
      ...Object.entries(bEnv).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
      '--',
      node,
      script,
    ];
    const a = run('claude', args);
    if (!a.ok) throw new Error(a.out || '向 Claude Code 添加 MCP 失败');
    setHooks('claude');
    return say('已安装到 Claude Code（直连本机目录，更新代码后无需重装），新会话中生效');
  }

  if (who === 'codex') {
    if (off) {
      run('codex', ['mcp', 'remove', 'board'], true);
      setHooks('codex');
      return say('已从 Codex 中卸载');
    }
    run('codex', ['mcp', 'remove', 'board'], true);
    const args = [
      'mcp',
      'add',
      'board',
      ...Object.entries(bEnv).flatMap(([k, v]) => ['--env', `${k}=${v}`]),
      '--',
      node,
      script,
    ];
    const a = run('codex', args);
    if (!a.ok) throw new Error(a.out || '向 Codex 添加 MCP 失败');
    setHooks('codex');
    return say(
      '已安装到 Codex。首次启动时需确认钩子，请输入 /hooks 并同意；不同意也可使用，但 agent 执行过程中无法收到你的留言',
    );
  }

  if (who === 'opencode') {
    const v = {
      type: 'local',
      command: [node, script],
      enabled: true,
      timeout: 120000,
      ...(Object.keys(bEnv).length ? { environment: bEnv } : {}),
    };
    if (
      edit(
        oc,
        (j) => {
          j.mcp = j.mcp || {};
          if (off) delete j.mcp.board;
          else j.mcp.board = v;
          if (!Object.keys(j.mcp).length) delete j.mcp;
        },
        { mcp: { board: v } },
        off,
        io,
      )
    )
      say(off ? '已从 OpenCode 中卸载' : '已安装到 OpenCode');
    return;
  }

  if (who === 'cursor') {
    const v = {
      command: node,
      args: [script],
      ...(Object.keys(bEnv).length ? { env: bEnv } : {}),
    };
    if (
      edit(
        cu,
        (j) => {
          j.mcpServers = j.mcpServers || {};
          if (off) delete j.mcpServers.board;
          else j.mcpServers.board = v;
        },
        { mcpServers: { board: v } },
        off,
        io,
      )
    )
      say(off ? '已从 Cursor 中卸载' : '已安装到 Cursor，请在设置的 MCP 中启用');
    return;
  }

  if (who === 'hooks') {
    const target = extra[0] || '';
    if (target && !['claude', 'codex'].includes(target))
      throw new Error('用法：node board.mjs install hooks [claude | codex]');
    const list = target
      ? [target]
      : [
          ...(fs.existsSync(claudeDir) || (off && fs.existsSync(cc)) ? ['claude'] : []),
          ...(fs.existsSync(cxDir) || (off && fs.existsSync(cx)) ? ['codex'] : []),
        ];
    if (!list.length) return say('未检测到 Claude Code 或 Codex 配置目录，未作修改');
    for (const c of list) setHooks(c);
    if (!off && list.includes('codex')) say('Codex 首次启动时需输入 /hooks 确认启用钩子');
    return;
  }

  say(
    `用法：node board.mjs ${off ? 'uninstall' : 'install'} ${WHO.join(' | ')}\n使用 magpie 统一管理时，可指定 agent：node board.mjs install magpie claude,codex,opencode\n其他客户端：添加本地 MCP，命令为  node "${script}"`,
  );
}
