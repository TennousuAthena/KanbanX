<!-- 头像：agent 是定格的脸，你和白板是图标 -->
<script lang="ts">
  import Icon from './Icon.svelte';
  import type { AvatarView } from './views.ts';

  let { m }: { m: AvatarView } = $props();
</script>

<i class={['av', m.face && 'bot', m.sm && 'sm', m.cls]} style="--c:{m.c}" title={m.t || undefined}>
  {#if m.face}<svg class="face" aria-hidden="true"><use href="#{m.face}" /></svg>{:else}<Icon k={m.ic} solid />{/if}
</i>
