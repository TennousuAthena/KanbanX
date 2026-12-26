<!-- 图标加几个字：按钮、标签里的一小段，不值得单独写组件的都用它 -->
<script lang="ts">
  import Icon from './Icon.svelte';
  import type { Bit } from './views.ts';

  let { m }: { m: Bit[] } = $props();
</script>

{#each m as x}{#if typeof x === 'string'}{x}{:else if 'ic' in x}<Icon
      k={x.ic}
      solid={x.solid}
      cls={x.cls}
    />{:else if 'undo' in x}<button data-undo="1"><Icon k="undo" />撤销</button>{:else}<svelte:element
      this={x.tag}
      class={x.cls}
    >
      {x.t}
    </svelte:element>{/if}{/each}
