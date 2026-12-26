/* 装到各个客户端里。改别人的配置文件之前先留一份备份，只加、只删自己那一段 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

/* node 的路径别带版本号，不然升级一次就找不到了 */
const NODE = (() => {
  const me = fs.realpathSync(process.execPath);
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    const f = path.join(d, process.platform === 'win32' ? 'node.exe' : 'node');
    try {
      if (fs.realpathSync(f) === me) return f;
    } catch (e) {
      /* 这里没有 */
    }
  }
  return process.execPath;
})();
const H = os.homedir(),
  say = (t) => console.log(t),
  tilde = (f) => f.replace(H, '~');
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.error) throw new Error(`未找到 ${cmd}，请先安装`);
  return { ok: r.status === 0, out: (r.stdout + r.stderr).trim() };
};
/* 读一份 JSON 配置，改完写回去。读不懂（比如带注释）就不动它，把要加的打印出来 */
function edit(file, fn, tip, off) {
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
function hooksIn(j, add) {
  j.hooks = j.hooks || {};
  for (const k in j.hooks) {
    j.hooks[k] = j.hooks[k].filter((g) => !mine(g));
    if (!j.hooks[k].length) delete j.hooks[k];
  }
  if (add) for (const k in add) j.hooks[k] = [...(j.hooks[k] || []), ...add[k]];
  if (!Object.keys(j.hooks).length) delete j.hooks;
}

export const WHO = ['claude', 'codex', 'opencode', 'cursor'];
export function install(who, { root, script, hooksFor, off }) {
  const cx = path.join(process.env.CODEX_HOME || path.join(H, '.codex'), 'hooks.json'),
    oc = path.join(process.env.XDG_CONFIG_HOME || path.join(H, '.config'), 'opencode', 'opencode.json'),
    cu = path.join(H, '.cursor', 'mcp.json');
  if (who === 'claude') {
    // 插件里 MCP 和钩子都带着
    if (off) {
      const a = run('claude', ['plugin', 'uninstall', 'board@agent-board']);
      run('claude', ['plugin', 'marketplace', 'remove', 'agent-board']);
      return say(a.ok ? '已从 Claude Code 中卸载' : a.out);
    }
    run('claude', ['plugin', 'uninstall', 'board@agent-board']);
    run('claude', ['plugin', 'marketplace', 'remove', 'agent-board']); // 装的是一份拷贝，再装一次就要换成新的
    const a = run('claude', ['plugin', 'marketplace', 'add', root]),
      b = run('claude', ['plugin', 'install', 'board@agent-board']);
    if (!b.ok) throw new Error(a.out + '\n' + b.out);
    return say('已安装到 Claude Code，新会话中生效');
  }
  if (who === 'codex') {
    if (off) {
      run('codex', ['mcp', 'remove', 'board']);
      if (fs.existsSync(cx)) edit(cx, (j) => hooksIn(j, null), {}, true);
      return say('已从 Codex 中卸载');
    }
    const a = run('codex', ['mcp', 'add', 'board', '--', NODE, script]);
    if (!a.ok) throw new Error(a.out);
    edit(cx, (j) => hooksIn(j, hooksFor('board', 'codex')), { hooks: hooksFor('board', 'codex') });
    return say(
      '已安装到 Codex。首次启动时需确认钩子，请输入 /hooks 并同意；不同意也可使用，但 agent 执行过程中无法收到你的留言',
    );
  }
  if (who === 'opencode') {
    const v = { type: 'local', command: [NODE, script], enabled: true, timeout: 120000 };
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
      )
    )
      say(off ? '已从 OpenCode 中卸载' : '已安装到 OpenCode');
    return;
  }
  if (who === 'cursor') {
    const v = { command: NODE, args: [script] };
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
      )
    )
      say(off ? '已从 Cursor 中卸载' : '已安装到 Cursor，请在设置的 MCP 中启用');
    return;
  }
  say(
    `用法：node board.mjs ${off ? 'uninstall' : 'install'} ${WHO.join(' | ')}\n其他客户端：添加本地 MCP，命令为  node "${script}"`,
  );
}
