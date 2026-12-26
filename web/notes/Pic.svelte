<!-- 一张图。头一次出现的淡入；见过的当场画出来，卡片更新时不会闪 -->
<script lang="ts">
  import type { PicView } from './view.ts';

  let { m }: { m: PicView } = $props();
</script>

{#if m}<img
    src={m.url || undefined}
    data-ref={m.ref}
    alt={m.alt}
    draggable="false"
    decoding={m.seen ? 'sync' : undefined}
    class={{ wait: !m.seen }}
  />{/if}
