<!-- 阻塞的一个源头：是什么、怎么了、马上能按什么 -->
<script lang="ts">
  import Need from '../cards/Need.svelte';
  import Text from '../cards/Text.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { SourceView } from './stuck.ts';

  let { m }: { m: SourceView } = $props();
</script>

<header>
  <span class="kd"><Icon k={m.ic} /></span><b>{m.zh}</b>{#if m.who}<Avatar m={m.who} /><span>
      {m.who.t}
    </span>{/if}{#if m.from}<span class="sx-b"><Icon k={m.from.ic} />{m.from.t}</span>{/if}{#if m.at}<time>
      <Icon k="clock" />{m.at}
    </time>{/if}
</header>
<h3>
  {#if m.off}<Avatar m={m.off} /><span>{m.t}</span>{:else if m.link}<button
      data-b={m.b}
      data-go={m.card}
      title="在白板中查看"
    >
      {m.t}<Icon k="go" />
    </button>{:else}{m.t}{/if}
</h3>
{#each m.body as x}{#if x.k === 'p'}<p class="sx-p">{x.t}</p>{:else if x.k === 'code'}<pre class="mc"><code>{x.t}</code
      ></pre>{:else if x.k === 'text'}<div class="sx-p"><Text m={x.m} /></div>{:else if x.k === 'need'}<Need
      m={x.m}
      id={m.card}
      board={m.b}
    />{/if}{/each}
<div class="sx-a">
  {#each m.acts as x}<button
      class={['btn', x.on && 'on', x.wrap && 'wrap']}
      data-b={m.b}
      data-sid={x.do ? m.id : undefined}
      data-sdo={x.do}
      data-todo={x.todo}
      data-todo2={x.todo2}
    >
      {#if x.ic}<Icon k={x.ic} />{/if}{x.t}
    </button>{/each}{#if m.card}<button
      class="btn icon"
      data-ask=""
      data-b={m.b}
      data-id={m.card}
      title="提问"
      data-why="处理前先了解情况"
    >
      <Icon k="chat" />
    </button>{/if}
</div>
