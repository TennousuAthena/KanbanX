<!-- 指着卡片时右上角的评论和编辑 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { BarView } from './view.ts';

  let { m, id }: { m: BarView; id: string } = $props();
</script>

<div class="cbar">
  {#if m.n || m.on}<button
      class={['cb', m.n && 'has', m.fresh && 'new']}
      data-act="thread"
      data-whole="1"
      data-id={id}
      title="评论"
    >
      <Icon k="comment" />{m.n || ''}
    </button>{/if}{#if m.on}<button class="cb" data-act="edit" data-id={id} title="编辑"><Icon k="edit" /></button>{/if}
</div>
