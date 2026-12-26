// agent 的小家伙来自 bloub（https://github.com/meowsora/bloub，MIT）。这里只取它的动画引擎，压成一份内联脚本，页面不联网也能用。
// 要升级：改版本号，再运行 npm run bloub（需要 npm 和 esbuild）
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const VER = '3.0.0-rc.2',
  dir = mkdtempSync(join(tmpdir(), 'bloub-')),
  run = (c, a) => execFileSync(c, a, { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'] });
try {
  run('npm', ['pack', '--silent', `@meowsora/bloub-core@${VER}`]);
  run('tar', ['xzf', readdirSync(dir).find((f) => f.endsWith('.tgz'))]);
  writeFileSync(join(dir, 'entry.js'), "export { BotEngine, SHAPES, EXPRESSIONS } from './package/dist/index.js'\n");
  run('esbuild', [
    'entry.js',
    '--bundle',
    '--minify',
    '--charset=utf8',
    '--format=iife',
    '--global-name=Bloub',
    '--outfile=out.js',
  ]);
  const lic = readFileSync(join(dir, 'package/LICENSE'), 'utf8').trim(),
    js = readFileSync(join(dir, 'out.js'), 'utf8').trim().replace('var Bloub=', 'export const Bloub=');
  if (js.includes('</script')) throw new Error('脚本里不能有 </script');
  writeFileSync(
    new URL('../web/vendor/bloub.js', import.meta.url),
    `/* 由 scripts/bloub.mjs 生成，别手改。bloub 动画引擎 ${VER}，https://github.com/meowsora/bloub\n\n${lic}\n*/\n${js}\n`,
  );
  console.log(`bloub ${VER}，${js.length} 字节`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
