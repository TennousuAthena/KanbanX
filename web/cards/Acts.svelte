<!-- 一排按钮。点了做什么由 main/actions.ts 按 data-act 分派 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { ActView } from '../ui/views.ts';

  let { list, id, board }: { list: ActView[]; id: string; board?: string } = $props();
</script>

{#each list as b (b.a + b.v)}<button
    class={['btn', b.on && 'ok']}
    data-b={board}
    data-act={b.a}
    data-v={b.v}
    data-id={id}
  >
    <Icon k={b.ic} />{b.t}
  </button>{/each}
