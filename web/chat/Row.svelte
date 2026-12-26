<!-- 回答里的一行：指着一张卡或一块看板，有的能直接选 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { RowView } from './view.ts';

  let { m, i, id }: { m: RowView; i: number; id: string } = $props();
</script>

<div class={['cr', m.cls]} data-focus={m.focus} data-chb={m.jump} style="--i:{i}">
  {#if m.who}<Avatar m={m.who} />{:else if m.n}<i class="cr-n">{m.n}</i>{:else}<span class="cr-i">
      <Icon k={m.ic} />
    </span>{/if}
  <div>
    <p>
      {@html m.t}{#if m.star}<em title="推荐"><Icon k="star" solid /></em>{/if}
    </p>
    {#if m.d}<small>{@html m.d}</small>{/if}
  </div>
  {#if m.act}<button class={['btn', m.act.on && 'on']} data-chr={i} data-m={id} disabled={m.act.off}>
      {#if m.act.chosen}<Icon k="check" />已决定{:else}{m.act.t}{/if}
    </button>{/if}
</div>
