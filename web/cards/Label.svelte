<!-- 字段名：图标好找，名字讲明白；关掉注释就只剩图标 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Word from '../ui/Word.svelte';

  let { f, t }: { f: string; t: string } = $props();
</script>

<span class="lbl" title={t}><Icon k={f} /><Word {t} /></span>
