<!-- 右上角的提示：哪个 agent 说了什么 -->
<script lang="ts">
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';
  import type { ToastView } from './toast.ts';

  let { m }: { m: ToastView } = $props();
</script>

<div class="tt">
  <span class="kd" style="--acc:var(--c)"><Icon k={m.ic} /></span>{m.t}<Avatar m={m.who} />{#if m.from}<span
      class="at-b"
    >
      <Icon k={m.from.ic} />{m.from.t}
    </span>{/if}<button class="mini" data-x title="关闭"><Icon k="x" /></button>
</div>
<div class="tb"><span>{m.d}</span><button class="btn icon" data-go title="查看"><Icon k="go" /></button></div>
