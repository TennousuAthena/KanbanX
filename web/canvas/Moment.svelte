<!-- 回放时顶上那条：什么时候、谁、做了什么 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { MomentView } from './timeline.ts';

  let { m }: { m: MomentView } = $props();
</script>

<Icon k="history" />{m.at}{#if m.did}<Avatar m={m.did.who} /><Icon k={m.did.ic} />{m.did.t}{/if}
