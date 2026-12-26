<!-- 右栏“评论” -->
<script lang="ts">
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import None from '../ui/None.svelte';
  import type { CommentsView } from './comments.ts';
  import Talk from './Talk.svelte';

  let { m }: { m: CommentsView } = $props();
</script>

{#each m.open as t (t.id)}<Talk m={t} />{:else}<None ic="comment" t="暂无评论" />{/each}{#if m.done.length}<div
    class="dr-sec"
  >
    <h4><Icon k="done" />已解决 {m.done.length}</h4>
    {#each m.done as t (t.id)}<Talk m={t} />{/each}
  </div>{/if}{#if m.mates.length}<details class="tech">
    <summary>agent 之间 {m.mates.length}</summary><Hint
      t="agent 之间的协调信息，无需处理"
    />{#each m.mates as t (t.id)}<Talk m={t} />{/each}
  </details>{/if}
