<!-- 收起来的一叠卡、整条收起的工作线，和把它们收回去的把手 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { FoldView } from './folds.ts';

  let { m }: { m: FoldView } = $props();
</script>

{#snippet dots()}{#each m.dots as v}<i style="--c:var({v})"></i>{/each}{/snippet}

{#if m.shape === 'grip'}<button class="gr" data-fold={m.key} title={m.title}>
    <Icon k={m.ic} /><span>{m.t}</span>
  </button>{:else if m.shape === 'bar'}<button class="br" data-fold={m.key} title={m.title}>
    {@render dots()}
  </button>{:else if m.shape === 'row'}<button class="sk row" data-fold={m.key} title={m.title} data-why={m.why}>
    <Icon k="fold" /><span class="sk-t">{m.t}</span><Icon k="down" />
  </button>{:else}<button class={['sk', m.cls]} data-fold={m.key} title={m.title} data-why={m.why}>
    <span class="sk-h">
      {#if m.ic}<Icon k={m.ic} />{/if}<b>{m.n}</b><Icon k="right" cls="go" />
    </span><span class="sk-t">{m.t}</span>{#if m.more}<span class="sk-d">{m.more}</span>{/if}<span class="sk-m">
      {@render dots()}
    </span>
  </button>{/if}
