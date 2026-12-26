<!-- 看全部时：最近停在哪几块 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { ContinueView } from './view.ts';

  let { m }: { m: ContinueView } = $props();
</script>

{#each m as x (x.b)}<button class="ct0" data-cont={x.b}>
    <span style="color:{x.c}"><Icon k={x.ic} solid /></span><span>
      <b>{x.t}</b>{#if x.at}<small>上次位置：「{x.at}」</small>{/if}{#if x.note}<q>{x.note}</q>{/if}
    </span><time>{x.ago}</time>
  </button>{/each}
