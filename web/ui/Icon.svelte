<script lang="ts">
  import { iconName, solidName } from './icon.ts';

  let { k, solid = false, cls = '' }: { k: string; solid?: boolean; cls?: string } = $props();
  const n = $derived(solid ? solidName(k) : iconName(k));
</script>

<svg class={['ico', (n === 'Play-f' || n === 'Pause-f') && 'med', cls]} aria-hidden="true"><use href="#r-{n}" /></svg>
