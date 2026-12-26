<!-- 左栏“待处理” -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import None from '../ui/None.svelte';
  import InboxItem from './InboxItem.svelte';
  import type { InboxView } from './view.ts';

  let { m }: { m: InboxView } = $props();
</script>

{#each m.list as x (x.key)}<InboxItem m={x} />{:else}<None
    ic="idle"
    t="暂无待处理事项"
    hint="新的提问、假设和结果将显示在此处"
  />{/each}{#if m.more}<button class="ib-all" data-lens="todo">
    <Icon k="inbox" />其余 {m.more} 项，逐项处理<Icon k="go" />
  </button>{/if}
