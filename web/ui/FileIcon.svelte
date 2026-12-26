<!-- 按扩展名配图标 -->
<script lang="ts" module>
  const BY_EXT = {
    pdf: 'FilePdf',
    zip: 'FileZip',
    md: 'FileText',
    tex: 'CodeFile',
    tsx: 'CodeFile',
    py: 'CodeFile',
    svg: 'Image',
    png: 'Image',
    html: 'BrowserCode',
    pptx: 'Presentation2',
  };
</script>

<script lang="ts">
  import Icon from './Icon.svelte';

  let { f }: { f: string } = $props();
  const k = $derived(BY_EXT[f.split('.').pop().toLowerCase()] || 'File');
</script>

<Icon {k} />
