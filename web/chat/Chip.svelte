<!-- 问的是哪张卡 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { ChipView } from './view.ts';

  let { m, x = false }: { m: ChipView; x?: boolean } = $props();
</script>

<span class="ch-k" data-focus={m.id} title={m.t}>
  <Icon k={m.ic} /><b>{m.b}</b>{#if x}<button class="mini" data-chx={m.id} title="移除此卡片">
      <Icon k="x" />
    </button>{/if}
</span>
