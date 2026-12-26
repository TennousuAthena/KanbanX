<!-- 附件还没传完，或者没传上去 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: { why: string; who: string; pct: number } } = $props();
</script>

{#if m.why}<Icon k="unlink" /><span style="overflow:hidden;text-overflow:ellipsis">
    {m.why}，{m.who}尚未上传
  </span><button class="btn" data-up="go" title="重试" data-why="重新连接后也会自动重试">
    <Icon k="again" />重试
  </button><button class="btn" data-up="stop" title="取消上传"><Icon k="x" />取消</button>{:else}<Icon k="need" /><span
    style="overflow:hidden;text-overflow:ellipsis"
  >
    正在上传 {m.who}
  </span><b style="font-variant-numeric:tabular-nums;padding-right:6px">{m.pct}%</b>{/if}
