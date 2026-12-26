<!-- “待处理”底下：前后翻、稍后处理 -->
<script lang="ts">
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { FootView } from './todo.ts';

  let { m }: { m: FootView } = $props();
</script>

{#if m}<button class="btn" data-mv="-1" disabled={!m.prev} title="上一项 ←"><Icon k="left" />上一项</button><button
    class="btn"
    data-late="1"
    title="移至最后 S"
    disabled={!m.late}
  >
    <Icon k="later" />稍后处理
  </button><button class="btn" data-b={m.b} data-go={m.id} data-lane={m.lane}>
    <Icon k="open" />在白板中查看
  </button><button class="btn" data-mv="1" disabled={!m.next} title="下一项 →">下一项<Icon k="right" /></button><Hint
    t={m.hint}
  />{/if}
