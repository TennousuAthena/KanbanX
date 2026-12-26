<!-- 选谁来回答 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { AnswererView } from './view.ts';

  let { m }: { m: AnswererView } = $props();
</script>

{#each m as x (x.v)}<button data-pickto={x.v} class={{ on: x.on }}>
    {#if x.who}<Avatar m={x.who} />{:else}<Icon k="wall" />{/if}<span><b>{x.t}</b><small>{x.d}</small></span>
  </button>{/each}
