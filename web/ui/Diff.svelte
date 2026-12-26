<!-- 改了什么：旧字划掉，新字标出 -->
<script lang="ts">
  let { m }: { m: { a: string; del: string; add: string; z: string } } = $props();
</script>

{m.a}{#if m.del}<del>{m.del}</del>{/if}{#if m.add}<ins>{m.add}</ins>{/if}{m.z}
