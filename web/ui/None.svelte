<!-- 空着的时候写一句 -->
<script lang="ts">
  import Hint from './Hint.svelte';
  import Icon from './Icon.svelte';

  let { ic, t, hint = '' }: { ic: string; t: string; hint?: string } = $props();
</script>

<div class="none"><Icon k={ic} />{t}</div>
{#if hint}<Hint t={hint} />{/if}
