<!-- 左栏“提醒事项” -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { KeepView } from './view.ts';

  let { m }: { m: KeepView } = $props();
</script>

{#each m as x (x.b + x.id)}<div
    class="kp"
    data-b={x.b}
    data-shelf={x.shelf || undefined}
    data-focus={x.card || undefined}
  >
    <span title={x.title}><Icon k={x.ic} /></span>
    <p>{x.t}<small>{x.d}</small></p>
    <button class="mini" data-b={x.b} data-kend="{x.id}/done" title="已完成"><Icon k="check" /></button><button
      class="mini"
      data-b={x.b}
      data-kend="{x.id}/drop"
      title="取消提醒"
    >
      <Icon k="x" />
    </button>
  </div>{/each}
