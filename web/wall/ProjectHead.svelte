<!-- 墙上的项目名 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  let { m }: { m: { id: string; c: string; ic: string; t: string } } = $props();
</script>

<div>
  <button class="pi" data-pick="p:{m.id}" title="更换图标" style="color:{m.c}"><Icon k={m.ic} solid /></button><span
    data-nm="p:{m.id}"
    title="双击重命名"
  >
    {m.t}
  </span>
</div>
<button data-addb={m.id} title="新看板"><Icon k="plus" /></button>
