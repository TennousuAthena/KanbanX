<!-- 一句注释。关掉“注释”就不显示 -->
<script lang="ts">
  let { t, cls = '' }: { t: string; cls?: string } = $props();
</script>

<p class={['nt', cls]}>{t}</p>
