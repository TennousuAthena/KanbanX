<!-- 接入 agent 的命令，一点就复制 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { Hookup } from './live.ts';

  let { m }: { m: Hookup[] } = $props();
</script>

{#each m as x (x.t)}<div class="hk-c">
    <b>{x.t}</b><code title={x.cmd}>{x.short}</code><button class="btn icon" data-lvcopy={x.cmd} title="复制">
      <Icon k="copy" />
    </button>
  </div>{/each}
