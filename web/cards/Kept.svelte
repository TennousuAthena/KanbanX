<!-- 离开以后变过什么，什么时候提醒 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { KeptView } from './view.ts';

  let { m }: { m: KeptView } = $props();
</script>

{#each m as x}<p class="cwas"><Icon k={x.ic} /><span>{x.t}</span></p>{/each}
