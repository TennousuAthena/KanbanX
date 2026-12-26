<!-- 左栏第一行：关注级别（看全部时是优先事项），右边是复核 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { MeView } from './view.ts';

  let { m }: { m: MeView } = $props();
</script>

<button class="me-a" data-me={m.me} title={m.title} data-why={m.why}>
  <Icon k={m.ic} /><b>{m.t}</b><span>{m.d}</span><Icon k="down" />
</button>{#if m.check}<button
    class="me-c"
    data-me="check"
    title="复核"
    data-why="尚未确认的决策，以及需要再次确认的事项"
  >
    <Icon k="check2" />{m.check}
  </button>{/if}
