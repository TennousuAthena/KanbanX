#!/usr/bin/env node
/* 核心的速度：2,500 多条事件、200 张卡。页面画得快不快另外在浏览器里量。
     node scripts/bench.mjs
     node scripts/bench.mjs --save /tmp/a.json      存下来
     node scripts/bench.mjs --compare /tmp/a.json   和上次比 */
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { app, board, inBoard } from '../core/context.ts';
import { foldsOf } from '../core/folds.ts';
import { downstream, graphOf } from '../core/graph.ts';
import { inboxItems } from '../core/inbox.ts';
import { layout } from '../core/layout.ts';
import { eid, emit, project } from '../core/log.ts';
import { makeBoard } from '../core/make.ts';
import { agentSummary } from '../core/summary.ts';
import { clone, same } from '../core/util.ts';

const arg = (n) => {
  const i = process.argv.indexOf(n);
  return i > 0 ? process.argv[i + 1] : null;
};
const results = (() => {
  const b = makeBoard({
    id: 'bench',
    name: 'Bench',
    agents: [
      { id: 'a1', name: 'Agent 1', role: 'Dev', color: '#5b6ee1' },
      { id: 'a2', name: 'Agent 2', role: 'QA', color: '#2a9d8f' },
      { id: 'a3', name: 'Agent 3', role: 'Ops', color: '#e76f51' },
      { id: 'a4', name: 'Agent 4', role: 'PM', color: '#e9c46a' },
    ],
  });
  return inBoard(b, () => {
    app.seeding = true;
    const ids = [];
    for (let i = 0; i < 200; i++) {
      const a = board.agentIds[i % 4];
      const kind = i < 3 ? 'goal' : i % 11 === 0 ? 'question' : i % 7 === 0 ? 'result' : 'plan';
      const id = 'c' + i;
      ids.push(id);
      emit({
        type: 'place',
        card: {
          id,
          kind,
          title: 'Card title number ' + i,
          agent: a,
          status: i % 5 === 0 ? 'done' : i % 3 === 0 ? 'running' : 'queued',
          summary: 'Summary text for card ' + i + ' with **bold** and `code`',
          steps: [
            { text: 'step 1', done: true },
            { text: 'step 2', done: false },
            { text: 'step 3', done: false },
          ],
          metrics: [{ k: 'p99', v: i * 3 + 'ms' }],
          options:
            kind === 'question'
              ? [
                  { label: 'A', detail: 'a' },
                  { label: 'B', detail: 'b' },
                ]
              : undefined,
          criteria: i < 2 ? [{ id: 'cr' + i, text: 'Criterion ' + i, owner: a }] : undefined,
          lane: kind === 'goal' ? 'anchor' : kind === 'question' ? 'decision' : a,
          unread: i % 4 === 0,
        },
      });
    }
    for (let i = 10; i < 200; i++) {
      if (i % 2 === 0)
        emit({ type: 'link', id: eid(ids[i - 3], ids[i], '依赖'), from: ids[i - 3], to: ids[i], rel: '依赖' });
      if (i % 4 === 0)
        emit({ type: 'link', id: eid(ids[i - 5], ids[i], '产出'), from: ids[i - 5], to: ids[i], rel: '产出' });
    }
    for (let i = 0; i < 120; i++) {
      emit({ type: 'comment', tid: 'th' + i, card: ids[i % 150], by: 'user', text: 'msg ' + i });
      if (i % 2) emit({ type: 'thread', tid: 'th' + i, patch: { status: 'resolved' } });
    }
    for (let i = 0; i < 100; i++) {
      emit({ type: 'tell', nid: 'tl' + i, id: ids[i % 120], by: board.agentIds[i % 4], k: 'way', text: 'Update ' + i });
    }
    for (let i = 0; i < 2000; i++) {
      emit({ type: 'update', id: ids[i % 200], patch: { summary: 'Updated summary ' + i, progress: (i % 100) / 100 } });
    }
    app.seeding = false;
    board.view = board.state;
    board.fl = foldsOf(board.view);
    const L0 = layout(board.view);
    board.L = L0;
    for (const [k, v] of Object.entries(L0.P || L0.pos || {})) board.vis[k] = { x: v.x, y: v.y };
    const cards = Object.values(board.state.cards);
    const edges = Object.values(board.state.edges);

    const out = {};
    function bench(name, iters, fn) {
      for (let i = 0; i < Math.min(5, iters); i++) fn();
      const samples = [];
      for (let r = 0; r < 5; r++) {
        const t0 = performance.now();
        for (let i = 0; i < iters; i++) fn();
        samples.push((performance.now() - t0) / iters);
      }
      samples.sort((a, c) => a - c);
      out[name] = samples[2]; // median ms/op
    }

    bench('project_end', 15, () => project(board.log.length - 1));
    bench('project_scrub20', 5, () => {
      for (let k = board.log.length - 20; k < board.log.length; k++) project(k);
    });
    bench('project_random', 15, () => project(1300));
    bench('graphOf_cached', 2000, () => graphOf(board.state));
    bench('graphOf_uncached', 40, () => {
      board.gr = null;
      graphOf(board.state);
    });
    bench('foldsOf_cached', 50, () => foldsOf(board.state));
    bench('layout_cached', 50, () => layout(board.state));
    bench('inboxItems', 100, () => inboxItems(board.state));
    bench('agentSummary_x4', 80, () => {
      for (const a of board.agentIds) agentSummary(board.state, a);
    });
    bench('inBoard_self_x1000', 30, () => {
      for (let i = 0; i < 1000; i++) inBoard(b, () => 1);
    });
    bench('clone_state', 15, () => clone(board.state));
    const S2 = clone(board.state);
    bench('same_equal_state', 20, () => same(board.state, S2));
    bench('downstream_x200', 15, () => {
      for (const id of ids) downstream(board.state, id);
    });
    return {
      meta: {
        events: board.log.length,
        cards: cards.length,
        edges: edges.length,
        threads: Object.keys(board.state.threads).length,
        tells: Object.keys(board.state.tells).length,
      },
      metrics: out,
    };
  });
})();

const save = arg('--save'),
  old = arg('--compare'),
  base = old ? JSON.parse(fs.readFileSync(old, 'utf8')) : null,
  { meta, metrics } = results;
if (save) fs.writeFileSync(save, JSON.stringify(results, null, 2));
console.log(`${meta.events} 条事件，${meta.cards} 张卡，${meta.edges} 条连线`);
for (const [k, v] of Object.entries(metrics))
  console.log(
    k.padEnd(22),
    `${v.toFixed(4)} ms`.padStart(12),
    base && base.metrics[k] != null
      ? `上次 ${base.metrics[k].toFixed(4)}，${(base.metrics[k] / Math.max(v, 1e-6)).toFixed(2)} 倍`
      : '',
  );
