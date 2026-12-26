<!-- 左栏“知会” -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import type { KnowView } from './view.ts';

  let { m }: { m: KnowView } = $props();
</script>

{#each m.list as x (x.board + x.id)}<div
    class="kw"
    data-b={x.board || undefined}
    data-open={x.tid || undefined}
    data-focus={(!x.tid && x.card) || undefined}
    data-lens={x.tid || x.card ? undefined : 'know'}
  >
    <span title={x.t}><Icon k={x.ic} /></span>
    <p><b>{x.t}</b>{x.d}</p>
    <button class="mini" data-b={x.board || undefined} data-told={x.id} data-v="ok" title="已知悉">
      <Icon k="check" />
    </button>
  </div>{/each}{#if m.n > 1}<button class="ib-all kn-a" data-lens="know">
    <Icon k="tell" />{m.more ? `其余 ${m.more} 项，` : ''}查看全部<Icon k="go" />
  </button>{/if}
