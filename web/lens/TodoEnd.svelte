<!-- 都处理完了。复核完的还能顺手调关注级别 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { EndView } from './todo.ts';

  let { m }: { m: EndView } = $props();
</script>

<div class="td-mates">
  {#each m.who as a}<span><Avatar m={a} /></span>{/each}
</div>
<h1>{m.t}</h1>
<p>{m.d}</p>
{#if m.stance}<div class="ck-s">
    {#each m.stance as x (x.k)}<button class={{ on: x.on }} data-stance={x.k}>
        <Icon k={x.ic} /><b>{x.t}</b><small>{x.d}</small>
      </button>{/each}
  </div>
  {#if m.hint}<p class="ck-h"><Icon k="auto" />{m.hint}</p>{/if}{/if}{#if m.more}<button class="btn on" data-scope="1">
    <Icon k="wall" />其他看板有 {m.more} 项待处理
  </button>{' '}{/if}<button class={['btn', !m.more && 'on']} data-lens="board">返回白板</button>
