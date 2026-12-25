// 用 prompt.txt 把 messages.jsonl 跑一遍，看分对多少。node run.mjs [提示词文件]
import { readFileSync, writeFileSync } from 'node:fs';
import { ask } from './model.mjs';
const prompt = readFileSync(process.argv[2] || 'prompt.txt', 'utf8').trim(), rows = readFileSync('messages.jsonl', 'utf8').trim().split('\n').map(JSON.parse), out = [];
let i = 0, tokens = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (i < rows.length) { const r = rows[i++], a = await ask(prompt, r.text); tokens += a.tokens; out.push({ ...r, got: a.text, ok: a.text === r.label }); } }));
out.sort((a, b) => a.id - b.id); writeFileSync('last.json', JSON.stringify(out, null, 1));
const ok = out.filter((x) => x.ok).length; console.log(`分对 ${ok} / ${out.length}（${(ok / out.length * 100).toFixed(1)}%），平均每条 ${Math.round(tokens / out.length)} 个 token`);
