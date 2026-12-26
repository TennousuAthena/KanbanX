<!-- 刚离开一块看板：位置记下了，想留一句就写 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: { b: string; at: string; half: boolean } } = $props();
</script>

<Icon k="here" /><span>
  「{m.b}」{#if m.at}位置已保存：<b>{m.at}</b>{:else}位置已保存{/if}{#if m.half}，未发送的内容已保留{/if}
</span><label>
  <Icon k="edit" /><input id="mk-q" placeholder="添加备注" maxlength="80" autocomplete="off" />
</label><button class="mini" data-mkx="1" title="关闭"><Icon k="x" /></button>
