<!-- 详情里的一节：小标题加内容 -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../ui/Icon.svelte';

  let { ic, t, children }: { ic: string; t: string; children: Snippet } = $props();
</script>

<div class="dr-sec">
  <h4><Icon k={ic} />{t}</h4>
  {@render children()}
</div>
