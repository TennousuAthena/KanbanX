<!-- 视角顶上那行数字 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import { WHY } from '../ui/notes.ts';
  import type { SumView } from './results.ts';

  let { m }: { m: SumView } = $props();
</script>

{#each m.list as x}<span class={x.cls || undefined}>{x.a}<b>{x.n}</b>{x.z}</span>{/each}{#if m.todo}<button
    class="rs-go"
    data-lens="todo"
  >
    <Icon k="inbox" />{m.todo} 项待处理<Icon k="go" />
  </button>{/if}{#if m.aim}<span class="rs-crit" title="标准" data-why={WHY.标准}><Icon k="aim" />{m.aim}</span>{/if}
