/* 拿真的 agent 跑一个活，旁边有个“用户”照剧本拍板、插话、改主意。
   node run.mjs 场景 模型 名字 [--client claude|codex|opencode] [--hooks 0 不装钩子] [--noboard 1 不接看板，比一比]
   结果：看板留在 BOARD_HOME 里，过程记在 运行目录/名字.*  */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SCENES } from './scenes.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)),
  SERVER = path.join(path.dirname(HERE), 'board.mjs'),
  RUNS = process.env.BOARD_RUNS,
  HOME = process.env.BOARD_HOME,
  PORT = process.env.BOARD_PORT,
  U = `http://127.0.0.1:${PORT}`;
const [scene, model, tag] = process.argv.slice(2),
  opt = (n) => {
    const i = process.argv.indexOf('--' + n);
    return i > 0 ? process.argv[i + 1] : null;
  },
  SC = SCENES[scene],
  client = opt('client') || 'claude',
  part = opt('part') || '',
  name = `${scene}-${tag}`,
  dir = path.join(RUNS, opt('dir') || name),
  out = path.join(RUNS, `${name}${part ? '-' + part : ''}`);
const env0 = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude/settings.json'), 'utf8')).env,
  key = () => JSON.parse(fs.readFileSync(path.join(HOME, 'daemon.json'), 'utf8')).token,
  wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  T0 = Date.now(),
  log = (...a) => {
    const l = `[${((Date.now() - T0) / 1000).toFixed(0).padStart(4)}s] ${a.join(' ')}`;
    console.log(l);
    fs.appendFileSync(out + '.log', l + '\n');
  };
const api = async (p, v) => {
  const r = await fetch(U + p, {
    method: v ? 'POST' : 'GET',
    headers: { 'X-Board-Key': key(), 'Content-Type': 'application/json' },
    body: v ? JSON.stringify(v) : undefined,
  });
  return r.json();
};

/* 一份干净的文件夹 */
if (!fs.existsSync(dir)) {
  fs.cpSync(path.join(HERE, 'scenes', SC.dir || scene), dir, { recursive: true });
  if (fs.existsSync(path.join(dir, '_make.mjs'))) {
    execFileSync(process.execPath, ['_make.mjs'], { cwd: dir });
    fs.rmSync(path.join(dir, '_make.mjs'));
  }
  const g = (...a) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, stdio: 'ignore' });
  g('init', '-q');
  g('add', '-A');
  g('commit', '-qm', '开始');
  if (SC.md) {
    fs.writeFileSync(path.join(dir, 'CLAUDE.md'), SC.md);
  }
}
fs.writeFileSync(out + '.log', '');
const role = part ? SC.parts[part] : SC,
  prompt = opt('say') || role.say;
log(scene, model, client, '|', prompt.replace(/\n/g, ' '));

/* 起 agent。命令关在沙盒里：只能写这个文件夹，只能连本机 */
const env = {
    PATH: process.env.PATH,
    HOME: os.homedir(),
    USER: process.env.USER,
    LANG: 'zh_CN.UTF-8',
    TMPDIR: process.env.TMPDIR,
    SHELL: '/bin/zsh',
    TERM: 'dumb',
    MODEL_KEY: env0.ANTHROPIC_AUTH_TOKEN,
    MODEL_NAME: process.env.EVAL_MODEL || '',
  },
  bEnv = {
    BOARD_HOME: HOME,
    BOARD_PORT: PORT,
    BOARD_KEEP: '1',
    ...(process.env.BOARD_HOLD ? { BOARD_HOLD: process.env.BOARD_HOLD } : {}),
  };
let cmd, args;
if (client === 'claude') {
  Object.assign(env, {
    ANTHROPIC_BASE_URL: env0.ANTHROPIC_BASE_URL,
    ANTHROPIC_AUTH_TOKEN: env0.ANTHROPIC_AUTH_TOKEN,
    ANTHROPIC_MODEL: model,
    ANTHROPIC_SMALL_FAST_MODEL: model,
    ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
    ANTHROPIC_DEFAULT_SONNET_MODEL: model,
    ANTHROPIC_DEFAULT_OPUS_MODEL: model,
    ENABLE_TOOL_SEARCH: 'true',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  });
  cmd = 'claude';
  args = [
    '-p',
    prompt,
    '--model',
    model,
    '--setting-sources',
    'project',
    '--strict-mcp-config',
    '--mcp-config',
    JSON.stringify({
      mcpServers: opt('noboard') ? {} : { board: { command: process.execPath, args: [SERVER], env: bEnv } },
    }),
    '--settings',
    JSON.stringify({
      sandbox: {
        enabled: true,
        autoAllowBashIfSandboxed: true,
        failIfUnavailable: true,
        allowUnsandboxedCommands: false,
        network: { allowLocalBinding: true, allowedDomains: ['127.0.0.1', 'localhost'], strictAllowlist: true },
      },
      ...(opt('hooks') === '0'
        ? {}
        : JSON.parse(execFileSync(process.execPath, [SERVER, 'hooks'], { encoding: 'utf8' }))),
    }),
    '--permission-mode',
    'acceptEdits',
    '--permission-prompts',
    'none',
    '--allowedTools',
    'mcp__board',
    '--disallowedTools',
    'WebSearch,WebFetch,CronCreate,ScheduleWakeup,Workflow',
    '--output-format',
    'stream-json',
    '--verbose',
    ...(opt('session') ? [opt('resume') ? '--resume' : '--session-id', opt('session')] : ['--no-session-persistence']),
  ];
} else if (client === 'codex') {
  const home = path.join(RUNS, '.codex');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(
    path.join(home, 'config.toml'),
    `model_provider = "gw"\n[model_providers.gw]\nname = "gw"\nbase_url = "${env0.ANTHROPIC_BASE_URL}/v1"\nwire_api = "responses"\nenv_key = "MODEL_KEY"\n[mcp_servers.board]\ncommand = "${process.execPath}"\nargs = [${JSON.stringify(SERVER)}]\ntool_timeout_sec = 120\n[mcp_servers.board.env]\n${Object.entries(
      bEnv,
    )
      .map(([k, v]) => `${k} = ${JSON.stringify(v)}`)
      .join('\n')}\n`,
  );
  if (opt('hooks') !== '0')
    fs.writeFileSync(
      path.join(home, 'hooks.json'),
      execFileSync(process.execPath, [SERVER, 'hooks', 'codex'], { encoding: 'utf8' }),
    );
  else fs.rmSync(path.join(home, 'hooks.json'), { force: true });
  Object.assign(env, { CODEX_HOME: home });
  cmd = 'codex';
  args = [
    'exec',
    '--json',
    '--skip-git-repo-check',
    '--dangerously-bypass-hook-trust',
    '-s',
    'workspace-write',
    '-m',
    model,
    prompt,
  ];
} else {
  // OpenCode 自己不关沙盒：用系统的沙盒包一层，只能写这个文件夹、只能连本机
  const x = path.join(RUNS, '.xdg'),
    cfg = path.join(x, 'config/opencode');
  fs.mkdirSync(cfg, { recursive: true });
  fs.writeFileSync(
    path.join(cfg, 'opencode.json'),
    JSON.stringify(
      {
        $schema: 'https://opencode.ai/config.json',
        providers: {
          magpie: {
            name: 'magpie',
            package: 'aisdk:@ai-sdk/openai-compatible',
            settings: { apiKey: '{env:MODEL_KEY}', baseURL: env0.ANTHROPIC_BASE_URL + '/v1' },
            models: { [model]: { name: model } },
          },
        },
        model: 'magpie/' + model,
        mcp: {
          board: {
            type: 'local',
            command: [process.execPath, SERVER],
            environment: bEnv,
            enabled: true,
            timeout: 120000,
          },
        },
      },
      null,
      1,
    ),
  );
  Object.assign(env, {
    XDG_CONFIG_HOME: path.join(x, 'config'),
    XDG_DATA_HOME: path.join(x, 'data'),
    XDG_CACHE_HOME: path.join(x, 'cache'),
    XDG_STATE_HOME: path.join(x, 'state'),
  });
  const w = [dir, x, fs.realpathSync(os.tmpdir()), '/private/tmp', '/dev']
    .map((d) => `(subpath ${JSON.stringify(d)})`)
    .join(' ');
  cmd = 'sandbox-exec';
  args = [
    '-p',
    `(version 1)(allow default)(deny file-write*)(allow file-write* ${w})(deny network-outbound)(allow network-outbound (remote ip "localhost:*") (remote unix-socket))`,
    'opencode',
    'run',
    '--standalone',
    '--auto',
    '--model',
    'magpie/' + model,
    '--format',
    'json',
    prompt,
  ];
}
const p = spawn(cmd, args, {
  cwd: dir,
  env,
  stdio: ['ignore', fs.openSync(out + '.json', 'w'), fs.openSync(out + '.err', 'w')],
});
let over = false,
  code = null;
p.on('exit', (c) => {
  over = true;
  code = c;
});
process.on('SIGTERM', () => p.kill('SIGTERM'));
process.on('SIGINT', () => p.kill('SIGTERM'));

/* 旁边的用户：看板上一有动静就看看剧本 */
const mem = {
  t0: T0,
  did: {},
  say: log,
  log,
  put: async (f, type) => {
    const r = await (
      await fetch(`${U}/api/media?b=${b}&name=${encodeURIComponent(f)}&type=${encodeURIComponent(type)}`, {
        method: 'POST',
        headers: { 'X-Board-Key': key() },
        body: fs.readFileSync(path.join(HERE, 'pics', f)),
      })
    ).json();
    if (!r.f) throw new Error(r.error || '图没传上去');
    return r.f;
  },
};
let b = null,
  quit = 0; // put：把 pics/ 里的图存进看板
const user = async (what, x = {}) => {
  const r = await api('/api/test', { b, do: what, ...x });
  log('用户', what, JSON.stringify(x).slice(0, 160));
  return r.r;
};
while (!over) {
  await wait(3000);
  if ((Date.now() - T0) / 60e3 > (+opt('max') || 30)) {
    log('太久了，停掉');
    p.kill('SIGTERM');
    await wait(3000);
    break;
  }
  try {
    if (!b) {
      const s = await api('/api/state'),
        pj = s.index.projects.find((q) => q.name === path.basename(dir).slice(0, 14));
      const bd = pj && s.index.boards.find((x) => pj.boards.includes(x.id));
      if (!bd) continue;
      b = bd.id;
      log('看板建好了', b, bd.name);
    }
    const v = await api('/api/test', { b, do: 'view' });
    if (opt('nouser')) {
      if (opt('stopat') && SC.stopAt && SC.stopAt(v, mem)) {
        log('到这里把它停掉，换人接手');
        p.kill('SIGKILL');
        break;
      }
      continue;
    }
    await SC.user(v, user, mem, (Date.now() - T0) / 1000, part);
  } catch (e) {
    log('用户这边出错', e.message);
  }
}
await wait(800);
const v = b ? await api('/api/test', { b, do: 'view' }) : null;
if (v) fs.writeFileSync(out + '.board.json', JSON.stringify(v, null, 1));
log(
  '结束',
  'exit=' + code,
  b ? `活 ${v.cards.filter((c) => ['plan', 'activity'].includes(c.kind)).length} 件` : '没用看板',
);
const chk = SC.check ? await SC.check(dir, v).catch((e) => ({ err: e.message })) : null;
if (chk) {
  log('验收', JSON.stringify(chk));
  fs.writeFileSync(out + '.check.json', JSON.stringify(chk, null, 1));
}
process.exit(0);
