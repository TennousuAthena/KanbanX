<!-- 详情里的整张便签：附件全部列出，字不折叠 -->
<script lang="ts">
  import { html } from '../ui/html.ts';
  import Media from './Media.svelte';
  import type { NoteFull } from './view.ts';

  let { m }: { m: NoteFull } = $props();
</script>

{#if m.media}<div class="np-dt"><Media m={m.media} id={m.id} /></div>{/if}{#if m.md}<div
    class="md"
    {@attach html(m.md)}
  ></div>{/if}
