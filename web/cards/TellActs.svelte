<!-- 对一条知会能做什么：知道了、照它建议的办、多问一句 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { TellActs } from './view.ts';

  let { m, board, ask = true }: { m: TellActs; board?: string; ask?: boolean } = $props();
</script>

<button class="btn ok" data-b={board} data-told={m.id} data-v="ok">
  <Icon k="check" />已知悉
</button>{#each m.ops as o, i}<button class="btn" data-b={board} data-told={m.id} data-v={i}>
    <Icon k={o.ic} />{o.t}
  </button>{/each}{#if ask}<button
    class="btn icon"
    data-b={board}
    data-ask={m.ask}
    data-id={m.card}
    title="提问"
    data-why="了解更多信息"
  >
    <Icon k="chat" />
  </button>{/if}
