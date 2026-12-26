<!-- “今日结果”右边：做完的任务、定下的决策 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { DoneView } from './results.ts';

  let { m }: { m: DoneView[] } = $props();
</script>

{#each m as s (s.t)}<section>
    <h4>{s.t}<em>{s.n}</em></h4>
    {#each s.list as x (x.b + x.id)}<button data-b={x.b} data-go={x.id} title="在白板中查看">
        <span><Icon k={s.ic} /></span><span>
          <b>{x.t}</b>{#if x.d}<small>{x.d}</small>{/if}
        </span><time>{x.at}</time>
      </button>{/each}{#if s.n > s.list.length}<p class="more">另有 {s.n - s.list.length} 项较早记录</p>{/if}
  </section>{/each}
