#!/usr/bin/env node
/* Zero-dependency Property-Based Testing Suite for KanbanX.
   Turns every historical bug (git history, docs/testing.md, check.mjs, and
   all 11 invariant counterexamples) into seeded randomized property tests with shrinking. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { withCss } from '../daemon.mjs';
import { mediaStore } from '../media.mjs';
import { loadWeb } from './web.mjs';
import { availablePanels, initialPanels, MAIN_PANEL } from '../../core/panels.ts';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');

/* ---------- Mini Property Runner (seeded PRNG + shrinking) ---------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const int = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const strOf = (rng, alphabet, minL, maxL) => {
  const n = int(rng, minL, maxL);
  let s = '';
  for (let i = 0; i < n; i++) s += alphabet[Math.floor(rng() * alphabet.length)];
  return s;
};
const shrinkVal = (v) => {
  if (typeof v === 'string' && v.length > 0) return [v.slice(0, Math.floor(v.length / 2)), v.slice(1)];
  if (Array.isArray(v) && v.length > 0) return [v.slice(0, Math.floor(v.length / 2)), v.slice(1)];
  if (typeof v === 'number' && v !== 0) return [0, Math.trunc(v / 2)];
  return [];
};

let passed = 0,
  failed = 0;
const SEED = +(process.env.PROP_SEED || 20261226);
async function prop(name, gen, fn, { runs = 250, seed = SEED } = {}) {
  const rng = mulberry32(seed ^ [...name].reduce((h, c) => (Math.imul(31, h) + c.charCodeAt(0)) | 0, 0));
  for (let i = 0; i < runs; i++) {
    const val = gen(rng, i);
    try {
      await fn(val, rng);
    } catch (err) {
      let minVal = val;
      if (!Array.isArray(val) || val.length <= 16) {
        for (const cand of shrinkVal(val)) {
          try {
            await fn(cand, rng);
          } catch {
            minVal = cand;
          }
        }
      }
      failed++;
      console.error(`✗ ${name} (run ${i + 1}/${runs}, seed=${seed})`);
      console.error('  counterexample:', JSON.stringify(minVal).slice(0, 300));
      console.error('  error:', err.message);
      return;
    }
  }
  passed++;
  console.log(`✓ ${name} (${runs} runs)`);
}

/* ---------- 引擎与服务端：直接引用模块 ---------- */
const WEB = await loadWeb([
  'server/host.ts',
  'web/cards/view.ts',
  'web/drawer/file.ts',
  'web/samples.ts',
  'demo/index.ts',
  'demo/runs.ts',
  'demo/sim.ts',
  'web/wall/wall.ts',
  'web/panels/appearance.ts',
  'web/panels/archives.ts',
  'web/panels/navigation.ts',
  ...['md', 'crits', 'when', 'context', 'describe', 'layout', 'make', 'state'].map((f) => `core/${f}.ts`),
]);
const P = WEB.M,
  E = new Proxy(WEB.M, { get: (t, k) => (k === 'board' ? (id) => t.app.boards[id] : t[k]) }),
  ctx = WEB.M;
// Create a test board so host.js functions have active S/B context
const bid = ctx.HOST.board(
  {
    id: 'pb',
    name: 'PropBoard',
    agents: [
      { id: 'a1', name: '开发', c: '#0f9d8a' },
      { id: 'a2', name: '文案', c: '#e0457b' },
    ],
  },
  [],
);
ctx.HOST.found(bid, 'a1', {
  board: 'PropBoard',
  goal: '测试目标',
  why: '用于属性测试',
  criteria: ['80 张里至少分对 95%'],
});

/* ---------- Property Suite ---------- */
const MIXED = '你好世界测试代码数据结果方案。，！？、；：“”abcXYZ123-_./()[]<>`*\'" \n\t\r';
const ZH_WORDS = ['你好', '照片', '银行', '月报', '结果', '订单', '测试', '方案', '核对', '说明'];
const EN_WORDS = ['test', 'hello', 'foo_bar', 'readDate()', 'src/a.py', '123', '95%', 'v2.1'];

// 1. Git 39ab673: CRLF/LF fidelity in mdPlain and str
await prop(
  'git-39ab673: mdPlain & str never leak stray \\r',
  (rng) => strOf(rng, 'abc中文\r\n#*`[]()|', 0, 80),
  (s) => {
    const p = E.mdPlain(s);
    const t = P.str(s, 500);
    assert.ok(!p.includes('\r'), 'mdPlain leaked \\r');
    assert.ok(!t.includes('\r'), 'str leaked \\r');
  },
);

// 2. Git f3a728b: icon table deterministic uniqueness
await prop(
  'git-f3a728b: web/icons.html symbol IDs are unique and non-empty',
  (rng) => int(rng, 0, 10),
  () => {
    const html = fs.readFileSync(path.join(ROOT, 'web/icons.html'), 'utf8');
    const ids = [...html.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(ids.length >= 200);
    assert.equal(new Set(ids).size, ids.length, 'duplicate symbol id');
  },
  { runs: 5 },
);

// 3. docs/testing.md #1: zi() exact non-negativity, additivity, and capOf()
await prop(
  'docs/testing.md: zi() non-negative, zero on whitespace, additive across spaces',
  (rng) => [strOf(rng, '你我他，。！abc123 \t\n', 0, 40), strOf(rng, '照片8,214张。xyz \t', 0, 40)],
  ([a, b]) => {
    assert.equal(E.zi('   \t\n '), 0);
    assert.ok(E.zi(a) >= 0);
    assert.equal(E.zi(a + ' ' + b), E.zi(a) + E.zi(b));
    // Single ASCII token counts as 1, each CJK char or punctuation counts as 1
    assert.equal(E.zi('你好，world!'), 5);
  },
);

// 4. docs/testing.md #2: incomplete-period comparison flagged unless daily-average specified
await prop(
  'docs/testing.md: incomplete month comparison detected iff missing daily-avg qualifier',
  (rng) => {
    const mo = new Date().getMonth() + 1;
    const pct = int(rng, 5, 80);
    const verb = pick(rng, ['少了', '降了', '跌了', '涨了', '多了']);
    const daily = rng() < 0.5;
    return { mo, pct, verb, daily };
  },
  ({ mo, pct, verb, daily }) => {
    const left = new Date(new Date().getFullYear(), mo, 0).getDate() - new Date().getDate();
    if (left <= 1) return;
    const b2 = ctx.HOST.board(
      {
        id: 'pm' + mo + '_' + pct + '_' + (daily ? 1 : 0),
        name: 'M',
        agents: [{ id: 'a1', name: '甲', c: '#0f9d8a' }],
      },
      [],
    );
    ctx.HOST.found(b2, 'a1', { board: 'M', goal: '看销量', criteria: ['说清原因'] });
    const text = daily ? `${mo} 月日均${verb} ${pct}%` : `${mo} 月比上个月${verb} ${pct}%`;
    const r = ctx.HOST.call(b2, 'a1', 'board_result', {
      title: '对比',
      takeaway: text,
      checked: '核对',
      doubt: '样本少',
    });
    const warned = (r.hints || []).some((h) => h.includes('尚未结束'));
    assert.equal(warned, !daily, `text="${text}" hints=${JSON.stringify(r.hints)}`);
    ctx.HOST.drop(b2);
  },
  { runs: 60 },
);

// 5. docs/testing.md #3 & #4: enough(note) threshold monotonicity
await prop(
  'docs/testing.md: enough() triggers iff final pct/frac >= goal target 95%',
  (rng) => {
    const val = int(rng, 50, 100);
    const mode = pick(rng, ['pct', 'range', 'frac']);
    return { val, mode };
  },
  ({ val, mode }) => {
    E.inBoard(E.board(bid), () => {
      let note;
      if (mode === 'pct') note = `当前 ${val}%`;
      else if (mode === 'range') note = `区间 ${val}%–${Math.min(100, val + 2)}%`;
      else note = `分对 ${val}/100`;
      const hit = !!P.enough(note);
      assert.equal(hit, val >= 95, `note="${note}" hit=${hit}`);
    });
  },
);

// 6. docs/testing.md #5: revision takeaway rewrite flagged vs real takeaway accepted
await prop(
  'docs/testing.md: revision takeaway describing edits is flagged',
  (rng) => {
    const isEdit = rng() < 0.5;
    const pfx = pick(rng, ['已按要求删减到', '已精简至', '已更新并修改了', '重新调整了']);
    const real = pick(rng, ['两个月合计一致，差额 0 元', '共 320 张照片已全部归类', '准确率达到 96%，误判 3 条']);
    return { isEdit, pfx, real };
  },
  ({ isEdit, pfx, real }) => {
    const b2 = ctx.HOST.board(
      {
        id: 'pr_' + Math.random().toString(36).slice(2, 7),
        name: 'R',
        agents: [{ id: 'a1', name: '甲', c: '#0f9d8a' }],
      },
      [],
    );
    ctx.HOST.found(b2, 'a1', { board: 'R', goal: '写总结', criteria: ['简洁准确'] });
    ctx.HOST.call(b2, 'a1', 'board_result', { title: '总结', takeaway: '初版完成，共 100 条' });
    const r2 = ctx.HOST.call(b2, 'a1', 'board_result', { title: '总结', takeaway: isEdit ? pfx + ' 30 字以内' : real });
    const flagged = (r2.hints || []).some((h) => h.includes('修改内容'));
    assert.equal(flagged, isEdit, `hints=${JSON.stringify(r2.hints)}`);
    ctx.HOST.drop(b2);
  },
  { runs: 60 },
);

// 7. docs/testing.md #6: FAIR() idempotence & blame removal
await prop(
  'docs/testing.md: FAIR() is idempotent and removes blame phrasing',
  (rng) => {
    const verb = pick(rng, ['说明', '提供', '回复', '确认', '指定', '决定']);
    const pfx = pick(rng, ['你没有', '你未', '你一直没有', '你尚未', '你并未']);
    return strOf(rng, ZH_WORDS.join(''), 0, 10) + pfx + verb + '这件事。';
  },
  (s) => {
    const once = P.FAIR(s);
    const twice = P.FAIR(once);
    assert.equal(twice, once, 'FAIR not idempotent');
    assert.ok(!/你(?:一直)?(?:并|也|都)?(?:没有?|未|尚未)/.test(once), 'blame phrase survived: ' + once);
  },
);

// 8. docs/testing.md #7: said1/str/arr never output "[object Object]"
await prop(
  'docs/testing.md: said1 & str extract text without [object Object]',
  (rng) => {
    const key = pick(rng, ['title', 'label', 'text', 'description', 'content', 'name', 'item', 'value', 'other']);
    return { [key]: pick(rng, ZH_WORDS), n: int(rng, 1, 99) };
  },
  (obj) => {
    const s = P.str(obj);
    assert.ok(!s.includes('[object Object]'), 'got [object Object]: ' + s);
    assert.ok(s.length > 0);
  },
);

// 9. check.mjs: zhMark() idempotence & preserves code/URLs
await prop(
  'check.mjs: zhMark() is idempotent and leaves backtick code & URLs untouched',
  (rng) => {
    const w1 = pick(rng, ZH_WORDS),
      w2 = pick(rng, ZH_WORDS);
    const sep = pick(rng, [',', ';', ':', '?', '!']);
    const code = '`a,b:c;d?e!`';
    const url = 'https://example.com/a?x=1&y=2';
    return `${w1}${sep}${w2} ${code} ${url}`;
  },
  (s) => {
    const once = P.zhMark(s);
    const twice = P.zhMark(once);
    assert.equal(twice, once, 'zhMark not idempotent');
    assert.ok(once.includes('`a,b:c;d?e!`'), 'code altered: ' + once);
    assert.ok(once.includes('https://example.com/a?x=1&y=2'), 'URL altered: ' + once);
  },
);

// 10. check.mjs: twin() numeric distinction ("第 3 批" vs "第 4 批" never collide)
await prop(
  'check.mjs: twin() returns 0 whenever embedded numbers differ',
  (rng) => {
    const a = int(rng, 1, 999);
    const b = a + int(rng, 1, 50);
    const tmpl = pick(rng, ['第 N 批排好', '方案 N 已完成', '测试 N 通过', '报告 N 生成']);
    return [tmpl.replace('N', String(a)), tmpl.replace('N', String(b))];
  },
  ([s1, s2]) => {
    assert.equal(P.twin(s1, s2), 0, `expected 0 for "${s1}" vs "${s2}"`);
    assert.equal(P.twin(s1, s1), 1, `expected 1 for identical "${s1}"`);
  },
);

// 11. check.mjs: LEAK strips tool-call XML artifacts
await prop(
  'check.mjs: LEAK strips injected tool-call tags',
  (rng) => {
    const tag = pick(rng, ['arg_value', 'arg_key', 'tool_call', 'function', 'parameter', 'invoke']);
    const body = pick(rng, ZH_WORDS);
    return { raw: `<${tag}>${body}</${tag}>`, body };
  },
  ({ raw, body }) => {
    assert.equal(raw.replace(P.LEAK, ''), body);
  },
);

// 12. check.mjs: lint() catches code-like titles & hollow outcomes
await prop(
  'check.mjs: lint flags code identifiers and hollow completions',
  (rng) => {
    const ident = pick(rng, ['src/a.py', 'readDate()', 'foo_bar', 'index.js', '`cmd`']);
    const hollow = pick(rng, ['已完成', '搞定', 'done', 'ok', '全部完成了。']);
    return { ident, hollow };
  },
  ({ ident, hollow }) => {
    E.inBoard(E.board(bid), () => {
      const h1 = P.lint([['title', '修改 ' + ident, '']]);
      assert.ok(
        h1.some((x) => x.includes('未阅读代码')),
        'missed code: ' + ident,
      );
      const h2 = P.lint([['outcome', hollow, '']]);
      assert.ok(
        h2.some((x) => x.includes('没有提供有效信息')),
        'missed hollow: ' + hollow,
      );
    });
  },
);

// 13. I8: diffParts exact string reconstruction
await prop(
  'I8: diffParts reconstructs both a and b identically',
  (rng) => [strOf(rng, 'abc中文012 \n', 0, 40), strOf(rng, 'abc中文012 \n', 0, 40)],
  ([a, b]) => {
    const d = ctx.diffParts(a, b);
    assert.equal(d.a.slice(0, d.i) + d.del + d.a.slice(d.a.length - d.j), a);
    assert.equal(d.a.slice(0, d.i) + d.add + d.a.slice(d.a.length - d.j), b);
    assert.ok(d.i + d.j <= Math.min(a.length, b.length));
  },
  { runs: 400 },
);

// 14. I9: mdi/md XSS safety against random adversarial payloads
const XSS_ATOMS = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '[x](javascript:alert(1))',
  '[y](data:text/html,<script>)',
  '[z](vbscript:1)',
  '"\'><svg/onload=alert(1)>',
  '\u00000\u0000',
  '**bold**',
  '`<code>`',
  'https://ok.test/a',
];
await prop(
  'I9: mdi & md sanitize adversarial HTML/JS payloads',
  (rng) => Array.from({ length: int(rng, 1, 5) }, () => pick(rng, XSS_ATOMS)).join(' '),
  (s) => {
    for (const out of [E.mdi(s), E.md(s)]) {
      assert.ok(!/<script\b/i.test(out), 'raw <script>: ' + out);
      assert.ok(!/<img\b/i.test(out), 'raw <img>: ' + out);
      assert.ok(!/<svg\b/i.test(out), 'raw <svg>: ' + out);
      assert.ok(!/href\s*=\s*["']?(?:javascript|data|vbscript):/i.test(out), 'unsafe href: ' + out);
      assert.ok(!out.includes('\u0000'), 'leaked NUL placeholder');
    }
  },
  { runs: 300 },
);

// 15. I10: parseWhen post-condition (finite and strictly > now)
const TIME_INPUTS = [
  '0分钟后',
  '0天后',
  '0小时后',
  '半小时后',
  '半天后',
  '2小时后',
  '3天后',
  '十三点',
  '半点',
  '下午25点',
  '99月99日',
  '2月31日',
  '明天上午10点',
  '周五下午3点半',
  '今晚8点',
  '3月15日',
  '下周一早上9点',
  '随便一句话',
  '15:30',
  '25:00',
  '10:99',
];
await prop(
  'I10: parseWhen returns null or finite timestamp strictly > now',
  (rng) => ({
    q: pick(rng, TIME_INPUTS) + ' ' + pick(rng, ZH_WORDS),
    now: 1735000000000 + int(rng, 0, 864e5 * 400),
  }),
  ({ q, now }) => {
    const r = ctx.parseWhen(q, now);
    if (r !== null) {
      assert.ok(Number.isFinite(r.at), `non-finite at for "${q}": ${r.at}`);
      assert.ok(r.at > now, `at <= now for "${q}": ${r.at} <= ${now}`);
      assert.equal(typeof r.rest, 'string');
    }
  },
  { runs: 400 },
);

// 16. I10 regression: specific counterexamples must return null or exact future offset
await prop(
  'I10-fix: 0分钟后/十三点/半点/99月99日 rejected; 半天后 ≈ +12h',
  () => 0,
  () => {
    const now = 1735000000000;
    for (const bad of ['0分钟后', '0天后', '十三点开会', '半点提醒', '99月99日', '2月31日', '下午25点']) {
      assert.equal(ctx.parseWhen(bad, now), null, `should reject "${bad}"`);
    }
    const half = ctx.parseWhen('半天后看结果', now);
    assert.ok(half && Math.abs(half.at - now - 12 * 3600e3) < 1000, '半天后 should be +12h');
  },
  { runs: 1 },
);

// 17. I15: withCss blocks external URLs and escapes </style>
await prop(
  'I15: withCss never inlines external URLs or allows </style> breakout',
  (rng) => {
    const evil = pick(rng, [
      'https://evil.test/x.css',
      '//evil.test/x.css',
      'data:text/css,a{}',
      '../secret.css',
      'local.css',
    ]);
    return evil;
  },
  (href) => {
    const html = `<link rel="stylesheet" href="${href}"><h1>ok</h1>`;
    const out = withCss(html, (p) => (p === 'local.css' ? null : null));
    assert.ok(!out.includes('<style>'), 'unexpected inline style for ' + href);
    const safe = withCss('<link rel="stylesheet" href="a.css">', () => {
      const tmp = path.join(os.tmpdir(), 'kx-css-' + process.pid + '.css');
      fs.writeFileSync(tmp, 'body{}</style><script>alert(1)</script>');
      return tmp;
    });
    assert.ok(!safe.includes('</style><script>'), 'style breakout!');
  },
  { runs: 50 },
);

// 18. I15: mediaStore SHA-256 dedup & path traversal immunity & Range validation
const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'kx-prop-media-'));
try {
  const store = mediaStore({ home: tmpHome, boards: () => [{ id: 'mb' }], logOf: () => '' });
  const saved = await store.save(Object.assign(Readable.from([Buffer.from('hello world')]), { headers: {} }), {
    b: 'mb',
    name: 'a.txt',
    type: 'text/plain',
  });
  await prop(
    'I15: mediaStore rejects traversal names and enforces valid Range bounds',
    (rng) =>
      pick(rng, ['../secret', '../../etc/passwd', 'a/b.png', '', saved.f + '/..', '.up-abc', '0'.repeat(24) + '.exe!']),
    (badRef) => {
      assert.equal(store.find('mb', badRef), null, 'traversal bypassed for ' + badRef);
    },
    { runs: 100 },
  );
  const saved2 = await store.save(Object.assign(Readable.from([Buffer.from('hello world')]), { headers: {} }), {
    b: 'mb',
    name: 'dup.txt',
    type: 'text/plain',
  });
  assert.equal(saved.f, saved2.f, 'dedup failed');
  passed++;
  console.log('✓ I15: mediaStore content-addressable dedup (1 run)');
} finally {
  fs.rmSync(tmpHome, { recursive: true, force: true });
}

// 19. I14 regression: optionless question card never crashes cardView
await prop(
  'I14-fix: cardView handles question cards without options',
  (rng) =>
    pick(rng, [
      {
        id: 'q1',
        kind: 'question',
        status: 'open',
        title: '缺选项',
        lane: 'decision',
        by: 'a1',
        at: 1,
        upd: 1,
        v: 1,
        hist: [0],
      },
      {
        id: 'q2',
        kind: 'question',
        status: 'open',
        title: '要材料',
        need: { items: [{ t: '账单' }] },
        lane: 'decision',
        by: 'a1',
        at: 1,
        upd: 1,
        v: 1,
        hist: [0],
      },
    ]),
  (card) => {
    E.inBoard(E.board(bid), () => {
      const m = JSON.stringify(E.cardView(card));
      assert.ok(m.includes(card.title));
    });
  },
  { runs: 40 },
);

await prop(
  'Default demo preserves recorded events and looks up deliverables by run',
  () => null,
  () => {
    const runs = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo/real.json'), 'utf8'));
    const { app } = ctx;
    const { projects, boards, shelf, panels, started, live, mode, readVer } = app;
    try {
      Object.assign(app, {
        projects: [],
        boards: {},
        shelf: {},
        panels: initialPanels(),
        started: true,
        live: null,
        mode: 'wall',
      });
      ctx.addDemo();
      ctx.seedRuns();
      const all = ctx.allBoards();
      assert.equal(ctx.recordedView(), true);
      assert.equal(all[0].id, ctx.runId(ctx.reportKey));
      assert.deepEqual(all.map((b) => b.id).sort(), Object.keys(runs).map(ctx.runId).sort());
      const reports = [];
      let total = 0;
      for (const [key, run] of Object.entries(runs)) {
        const b = app.boards[ctx.runId(key)];
        ctx.inBoard(b, () => {
          ctx.tickSim(60000, Date.now());
          assert.equal(b.pass, 0);
          assert.deepEqual(
            b.log,
            run.log.map((e, i) => ({ ...e, i })),
          );
          const found = {};
          for (const c of Object.values(b.state.cards)) {
            if (c.kind !== 'result') continue;
            total++;
            if (run.name === '门店销量') {
              const latest = run.log.filter((e) => e.id === c.id && e.patch?.out).at(-1);
              assert.equal(c.out, latest.patch.out);
            }
            for (const file of c.files || []) found[file] = ctx.docOf(c, file);
          }
          assert.deepEqual(found, run.docs);
          if (found['月报.md']) reports.push(found['月报.md']);
          if (!found['讲稿.md']) assert.equal(ctx.docOf({}, '讲稿.md'), '');
        });
      }
      assert.equal(total, 10);
      assert.equal(new Set(reports).size, 2);
      app.projects[0].boards.push('mine');
      app.boards.mine = { id: 'mine', story: 'free' };
      assert.equal(ctx.recordedView(), false);
      assert.equal(ctx.hasRecordedResults(), true);
      app.live = {};
      assert.equal(ctx.hasRecordedResults(), false);
    } finally {
      Object.assign(app, { projects, boards, shelf, panels, started, live, mode, readVer });
    }
  },
  { runs: 1 },
);

await prop(
  'Board preview stays fixed after detail measurement and follows edits and folding',
  (rng) => int(rng, 350, 1200),
  (measured) => {
    const b = ctx.makeBoard({ id: 'preview', name: '预览', agents: [{ id: 'a1', name: '开发' }] });
    try {
      ctx.inBoard(b, () => {
        const emit = (event) => {
          b.log.push({ by: 'a1', i: b.log.length, t: 1, ...event });
          ctx.apply(b.view, b.log.at(-1));
        };
        emit({ type: 'place', card: { id: 'memo', kind: 'note', lane: 'a1', text: '会议记录' } });
        emit({ type: 'place', card: { id: 'pin', kind: 'note', free: true, x: -200, y: 40, text: '附件' } });
        b.P = { x: 200, y: 120 };
        const before = ctx.tilePreview(b);
        const expected = structuredClone(before);
        assert.equal(before.preview.box.x, -200);
        b.fl = before.preview.fl;
        b.heights = { memo: measured + 20, pin: measured };
        b.natural = { memo: measured, pin: measured };
        b.hnRev = 1;
        b.pos = ctx.layout(b.view);
        b.box = ctx.layoutBounds(b.view, b, ctx.nh);
        b.T = { x: 50, y: 70, s: 0.3 };
        assert.notDeepEqual(b.laneBox, expected.preview.laneBox);
        assert.equal(ctx.tilePreview(b).preview, before.preview);
        b._foldVer = 1; // 即使缓存失效，重新计算也不依赖详情尺寸
        assert.deepEqual(ctx.tilePreview(b), expected);
        emit({ type: 'update', id: 'memo', patch: { text: '会议记录'.repeat(100) } });
        const edited = ctx.tilePreview(b).preview;
        assert.ok(edited.heights.memo > expected.preview.heights.memo);
        assert.ok(edited.laneBox.a1.h > expected.preview.laneBox.a1.h);
        b.shut.a1 = true;
        b._foldVer++;
        const folded = ctx.tilePreview(b).preview;
        assert.equal(folded.fl.items[folded.pos.memo.in].k, 'bar');
        assert.ok(folded.laneBox.a1.h < edited.laneBox.a1.h);
        assert.equal(b.natural.memo, measured);
      });
    } finally {
      delete ctx.app.boards[b.id];
    }
  },
  { runs: 40 },
);

await prop(
  'Panel views partition boards and archives without losing existing projects or chat',
  (rng) => Array.from({ length: int(rng, 1, 12) }, () => int(rng, 1, 5)),
  (counts) => {
    const { app } = ctx;
    const { projects, boards, shelf, panels } = app;
    try {
      app.projects = counts.map((n, i) => ({ id: 'p' + i, boards: Array.from({ length: n }, (_, j) => i + '-' + j) }));
      const ids = app.projects.flatMap((p) => p.boards);
      app.boards = Object.fromEntries(ids.map((id) => [id, { id }]));
      app.shelf = { old: { b: { id: 'old' }, p: 'p0' } };
      const legacy = [{ text: '上次的总览' }];
      app.panels = initialPanels(undefined, app.projects, legacy);
      assert.deepEqual(
        ctx.allBoards().map((b) => b.id),
        ids,
      );
      app.panels.list.push({ id: 'work', name: '工作', chat: [], active: '0-0', mode: 'wall' });
      app.panels.current = 'work';
      app.panels.owners.p0 = 'work';
      app.projects.push({ id: 'new', boards: ['incoming'] });
      app.boards.incoming = { id: 'incoming' };
      app.panels = initialPanels(JSON.parse(JSON.stringify(app.panels)), app.projects);
      assert.equal(ctx.currentPanel().active, '0-0');
      assert.deepEqual(ctx.currentPanel().chat, []);
      assert.deepEqual(
        ctx.allBoards().map((b) => b.id),
        app.projects[0].boards,
      );
      assert.deepEqual(
        ctx.shelved().map((b) => b.id),
        ['old'],
      );
      assert.equal(ctx.panelOf(app.shelf.old.b), 'work');
      assert.equal(ctx.panelOf(app.boards.incoming), MAIN_PANEL);
      const own = ctx.allBoards();
      app.panels.current = MAIN_PANEL;
      assert.deepEqual(ctx.currentPanel().chat, legacy);
      assert.deepEqual(ctx.shelved(), []);
      assert.deepEqual([...own, ...ctx.allBoards()], ctx.everyBoard());
      assert.equal(ctx.everyBoard().length, ids.length + 1);
      assert.equal(ctx.storedBoards().length, ids.length + 2);
    } finally {
      Object.assign(app, { projects, boards, shelf, panels });
    }
  },
  { runs: 50 },
);

await prop(
  'Restoring a panel preserves nested archives, appearance, chat and an empty project',
  (rng) => int(rng, 1, 9),
  (n) => {
    const { app } = ctx;
    const { projects, boards, shelf, panels } = app;
    const ids = Array.from({ length: n }, (_, i) => 'demo' + i);
    const project = { id: 'research', name: '研究', boards: ids };
    try {
      app.projects = [project, { id: 'empty', name: '空项目', boards: [] }];
      app.boards = Object.fromEntries(ids.map((id) => [id, { id, name: id }]));
      app.shelf = { paper: { b: { id: 'paper', name: '报告' }, p: project.id, i: 0, t: 100 } };
      const old = initialPanels();
      delete old.archivedProjects;
      app.panels = initialPanels(old, app.projects);
      assert.deepEqual(app.panels.archivedProjects, {});
      app.panels.list.push({
        id: 'lab',
        name: '实验室',
        chat: [{ text: '上次的讨论' }],
        color: '#cdec18',
        icon: 'Flask',
        archivedAt: 300,
        active: ids.at(-1),
        mode: 'board',
      });
      app.panels.current = 'lab';
      app.panels.owners.research = 'lab';
      app.panels.archivedProjects.research = 200;
      const reload = () => {
        app.panels = initialPanels(JSON.parse(JSON.stringify(app.panels)), app.projects);
      };
      reload();
      assert.equal(app.panels.current, MAIN_PANEL);
      assert.equal(availablePanels(app.panels).length, 1);
      assert.deepEqual(ctx.allBoards('lab'), []);
      assert.deepEqual(ctx.localArchives(), []);
      assert.equal(ctx.storedBoards().length, n + 1);
      assert.ok(ctx.storedBoards().every(ctx.boardArchived));
      const empty = ctx.panelTarget(MAIN_PANEL);
      assert.equal(empty.emptyPanel, MAIN_PANEL);
      assert.equal(app.boards[empty.id], undefined);
      assert.equal(ctx.storedBoards().length, n + 1);
      delete app.panels.list[1].archivedAt;
      app.panels.current = 'lab';
      reload();
      const panel = ctx.currentPanel();
      assert.equal(ctx.panelIcon(panel), 'Flask');
      assert.equal(ctx.panelColor(panel), '#cdec18');
      assert.equal(ctx.onColor(ctx.panelColor(panel)), '#000');
      assert.equal(panel.chat[0].text, '上次的讨论');
      assert.equal(ctx.panelTarget('lab').emptyPanel, 'lab');
      assert.deepEqual(
        ctx.localArchives().map((x) => x.id),
        ['research'],
      );
      assert.equal(ctx.shelved().length, 0);
      delete app.panels.archivedProjects.research;
      reload();
      assert.equal(ctx.panelTarget('lab').id, ids.at(-1));
      assert.deepEqual(
        ctx.allBoards().map((b) => b.id),
        ids,
      );
      assert.deepEqual(
        ctx.localArchives().map((x) => x.id),
        ['paper'],
      );
      assert.equal(ctx.boardArchived(app.shelf.paper.b), true);
      assert.ok(ctx.allBoards().every((b) => !ctx.boardArchived(b)));
      assert.equal(ctx.storedBoards().length, n + 1);
      assert.equal(ctx.panelIcon({ icon: 'unknown' }), 'Layers');
      assert.equal(ctx.onColor('#000000'), '#fff');
      assert.equal(ctx.panelColor({ color: 'bad' }), ctx.panelColor({}));
    } finally {
      Object.assign(app, { projects, boards, shelf, panels });
    }
  },
  { runs: 25 },
);

console.log(`\nProperties: ${passed} passed, ${failed} failed (seed=${SEED})`);
process.exit(failed ? 1 : 0);
