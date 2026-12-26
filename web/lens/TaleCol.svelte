<!-- 上下游的一列 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { TaleCol } from './tale.ts';

  let { m }: { m: TaleCol } = $props();
</script>

<div class={['tc', m.side ? 'r' : 'l']}>
  {#if m.first}<h4>{m.side ? '影响' : '来源'}</h4>{/if}{#each m.list as x (x.id)}<button
      class={['tn', x.bad && 'bad', x.hold && 'hold']}
      data-tale={x.id}
      data-t={x.id}
      data-src={x.src}
      data-ps={x.ps}
      style="--acc:var({x.c})"
    >
      <small><Icon k={x.ic} />{x.rel}</small><b>{x.t}</b>{#if x.say}<p>{x.d}</p>{/if}<span>
        {#if x.who}<Avatar m={x.who} />{/if}{x.st}{#if x.more}<em>{m.side ? '后续' : '上游'}另有 {x.more} 张</em>{/if}
      </span>
    </button>{/each}{#if m.more}<button class="tn-m" data-wide={m.key}>其余 {m.more} 张</button>{/if}
</div>
