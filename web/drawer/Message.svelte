<!-- 一条评论 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import { html } from '../ui/html.ts';
  import type { MessageView } from './comments.ts';
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: MessageView } = $props();
</script>

<div class="msg">
  <Avatar m={m.who} />
  <div class="mt"><b>{m.who.t}</b>{m.at}</div>
  <div class="mb md" {@attach html(m.md)}></div>
  {#if m.ref}<button class="ref" data-focus={m.ref.id}><Icon k={m.ref.ic} />{m.ref.t}<Icon k="go" /></button>{/if}
</div>
