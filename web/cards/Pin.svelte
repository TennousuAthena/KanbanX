<!-- 卡片里某一处的评论：有就写几条，没有就指着才出现 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { PinView } from './view.ts';

  let { m, id }: { m: PinView; id: string } = $props();
</script>

{#if m && m.n}<button class={['pin has', m.fresh && 'new']} data-act="thread" data-id={id} title="查看评论">
    {m.n}
  </button>{:else if m}<button class="pin add" data-act="thread" data-id={id} title="评论">
    <Icon k="comment" />
  </button>{/if}
