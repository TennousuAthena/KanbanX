import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const FILE = process.env.JIZHANG_FILE || 'data/账本.json';

export function load() {
  return existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : [];
}

export function save(entries) {
  writeFileSync(FILE, JSON.stringify(entries, null, 2));
}
