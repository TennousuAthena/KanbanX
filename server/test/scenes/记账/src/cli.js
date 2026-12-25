import { readFileSync } from 'node:fs';
import { importCsv } from './import.js';
import { load, save } from './store.js';

const [cmd, ...args] = process.argv.slice(2);

if (cmd === 'import') {
  const entries = args.flatMap((f) => importCsv(readFileSync(f, 'utf8')));
  save(entries);
  const total = entries.reduce((s, e) => s + e.amount, 0);
  console.log(`导入 ${entries.length} 笔，合计 ${total} 元`);
} else if (cmd === 'list') {
  for (const e of load()) console.log(`${e.date}  ${e.desc}  ${e.amount}  ${e.category}  ${e.who}`);
} else {
  console.log('用法：node src/cli.js import <文件…> | list');
}
