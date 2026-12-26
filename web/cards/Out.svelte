<!-- 成品原文，一点就复制 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { Block } from './view.ts';

  let { m, id, board }: { m: Extract<Block, { k: 'out' }>; id: string; board?: string } = $props();
</script>

<div class="outt" data-f="out" data-p="out" data-pl="原文">
  <p>{m.t}</p>
  <small class={{ ov: m.over }} title={m.tip}>{m.n} 字{m.over ? `，超出 ${m.over}` : ''}</small><button
    class="mini"
    data-copyout={id}
    data-b={board}
    title="复制"
  >
    <Icon k="copy" />
  </button>
</div>
