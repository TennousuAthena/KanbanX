<!-- 要你提供的东西：一项一勾 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { Block } from './view.ts';

  let { m, id, board }: { m: Extract<Block, { k: 'need' }>; id: string; board?: string } = $props();
</script>

<ul class="nd">
  {#each m.items as x (x.i)}<li class={{ on: x.ok }}>
      <button
        data-b={m.on ? board : undefined}
        data-act={m.on ? 'got' : undefined}
        data-v={m.on ? x.i : undefined}
        data-id={m.on ? id : undefined}
        disabled={!m.on}
        title={x.ok ? '标记为未提供' : '标记为已提供'}
      >
        <Icon k={x.ok ? 'done' : 'plan'} solid={x.ok} />
      </button><span>
        <b>{x.t}</b>{#if x.d}<small>{x.d}</small>{/if}
      </span>
    </li>{/each}
</ul>
{#if m.where}<p class="nd-w"><Icon k="project" /><span>{m.where}</span></p>{/if}
