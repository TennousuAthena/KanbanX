<!-- 柱状图。每根柱子都能单独评论 -->
<script lang="ts">
  import { CHART, type ChartView } from './view.ts';

  let { m, id }: { m: ChartView; id: string } = $props();
  const { W, H, pl } = CHART;
</script>

{#if m.title}<div class="cap">{m.title}</div>{/if}<svg viewBox="0 0 {W} {H}">
  {#each m.grid as g}<line class="gl" x1={pl} x2={W} y1={g.y} y2={g.y} /><text x={pl - 5} y={g.ty} text-anchor="end">
      {g.t}
    </text>{/each}{#each m.bars as b}<rect
      class="bar"
      data-p={b.key}
      data-pl={b.label}
      data-act="thread"
      data-id={id}
      x={b.x}
      y={b.y}
      width={b.w}
      height={b.h}
      rx="2"
      fill={b.c}
    >
      <title>{b.tip}</title>
    </rect>{#if b.v}<text class="vl" x={b.cx} y={b.vy} text-anchor="middle">{b.v}</text>{/if}{#if b.dot}<circle
        class="bdot"
        cx={b.cx}
        cy={b.dot}
        r="4.5"
      />{/if}{/each}{#each m.names as n}<text x={n.x} y={H - 4} text-anchor="middle">{n.t}</text>{/each}
</svg>{#if m.legend.length}<div class="chart-lg">
    {#each m.legend as l}<span><i style="background:{l.c}"></i>{l.t}</span>{/each}
  </div>{/if}
