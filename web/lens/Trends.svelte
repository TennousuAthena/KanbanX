<!-- 同一个指标的走势：在变好还是变差，达没达标 -->
<script lang="ts">
  import { TREND, type TrendView } from './results.ts';

  let { m }: { m: TrendView[] } = $props();
  const { W, H } = TREND;
</script>

{#each m as x}<div class="tr">
    <span title={x.k} data-why={x.why}>{x.k}</span>
    <p>
      <b>{x.now}</b><em>起始 {x.from}，共 {x.dots.length} 次</em>{#if x.aim}<em class={x.aim.ok ? 'ok' : 'ng'}>
          {x.aim.ok ? '已达标' : '未达标'}
          {x.aim.t}
        </em>{/if}
    </p>
    <svg viewBox="0 0 {W} {H}">
      {#if x.aim}<line x1="0" x2={W} y1={x.aim.y} y2={x.aim.y} />{/if}<polyline
        points={x.line}
      />{#each x.dots as d}<circle
          cx={d.x}
          cy={d.y}
          r={d.r}
          data-b={x.b}
          data-go={d.id}
          data-tip={d.t}
          data-why={d.why}
        />{/each}
    </svg>
  </div>{/each}
