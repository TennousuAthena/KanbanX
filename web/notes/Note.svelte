<!-- 一张便签：附件在上，正文在下 -->
<script lang="ts">
  import Bar from '../cards/Bar.svelte';
  import Kept from '../cards/Kept.svelte';
  import Tail from '../cards/Tail.svelte';
  import { html } from '../ui/html.ts';
  import Icon from '../ui/Icon.svelte';
  import Media from './Media.svelte';
  import Reads from './Reads.svelte';
  import type { NoteView } from './view.ts';

  let { m }: { m: NoteView } = $props();
</script>

<Bar m={m.bar} id={m.id} />
<div class={['np', m.cls]}>
  <Media m={m.media} id={m.id} />{#if m.lead}<p class="np-far">{m.lead}</p>{/if}<Kept m={m.kept} />{#if m.text}<div
      class="np-tx"
      data-f="text"
    >
      <div class={['md', m.text.cut && 'np-cut']} {@attach html(m.text.html)}></div>
      {#if m.text.fold}<button class="lnk fx" data-fold={m.text.fold.key}>
          {#if m.text.fold.open}<Icon k="upc" />收起{:else}展开全文<Icon k="down" />{/if}
        </button>{/if}
    </div>{/if}<Tail {m} id={m.id} /><Reads m={m.reads} id={m.id} />
</div>
{#if m.far}<div class="far-ic"><Icon k="note" solid /></div>{/if}
