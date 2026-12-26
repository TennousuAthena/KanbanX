<!-- 一串评论，点了到白板上看 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { TalkView } from './comments.ts';
  import Message from './Message.svelte';

  let { m }: { m: TalkView } = $props();
</script>

<div class={['ct', !m.open && 'closed']} data-open={m.id}>
  <div class="ct-h">
    {#if m.ic}<Icon k={m.ic} />{/if}{m.t}{#if m.label}<span class="at">{m.label}</span>{/if}
  </div>
  {#each m.msgs as x}<Message m={x} />{/each}
</div>
