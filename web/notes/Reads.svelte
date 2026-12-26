<!-- 谁会读到这张便签 -->
<script lang="ts">
  import Links from '../cards/Links.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import type { ReadsView } from './view.ts';

  let { m, id }: { m: ReadsView; id: string } = $props();
</script>

<div class="np-ft reads">
  {#each m.who as a}<Avatar m={a} />{/each}{#if m.said}<span>{m.said}</span>{/if}<span class="hd-r">
    <Links n={m.links} {id} />
  </span>
</div>
