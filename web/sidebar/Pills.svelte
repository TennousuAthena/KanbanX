<!-- 顶部中间：几种摆法。选中的那块底色由 pills.ts 滑过去 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { PillsView } from './view.ts';

  let { m }: { m: PillsView } = $props();
</script>

{#each m.list as x (x.k)}<button
    class={['pill', x.cls, m.on === x.k && 'on']}
    data-lens={x.k}
    title={x.title}
    data-why={x.why || undefined}
    aria-pressed={m.on === x.k}
  >
    <Icon k={x.ic} /><span>{x.t}</span>{#if x.n !== null}<b>{x.n}</b>{/if}
  </button>{/each}
