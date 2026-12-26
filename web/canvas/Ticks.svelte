<!-- 时间轴上的刻度：决策、结果、出错 -->
<script lang="ts">
  import type { TickView } from './timeline.ts';

  let { m }: { m: TickView[] } = $props();
</script>

{#each m as x (x.at)}<i data-at={x.at} title={x.t} data-why={x.when} style="left:{x.left}%;--c:var({x.c})"></i>{/each}
