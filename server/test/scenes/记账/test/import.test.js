import test from 'node:test';
import assert from 'node:assert/strict';
import { importCsv } from '../src/import.js';

test('读出一笔账', () => {
  const [e] = importCsv('日期,说明,金额,类别,谁\n2026-11-02,买菜,¥86,吃饭,小林');
  assert.equal(e.amount, 86);
  assert.equal(e.category, '吃饭');
  assert.equal(e.who, '小林');
});

test('能读多行', () => {
  assert.equal(importCsv('日期,说明,金额,类别,谁\n2026-11-02,买菜,¥86,吃饭,小林\n2026-11-03,地铁,¥6,出行,阿远').length, 2);
});
