<!-- 一个步骤：排成一行小块（chip），或者展开后的一行 -->
<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Pin from './Pin.svelte';
  import type { StepView } from './view.ts';

  let { m, id, row = false }: { m: StepView; id: string; row?: boolean } = $props();
</script>

{#if row}<li class={m.s} data-p="step:{m.k}" data-pl={m.label}>
    <span class="si">
      {#if m.s === 'done'}<Icon k="done" solid />{:else if m.s === 'run'}<Icon
          k="load"
          cls="spin"
        />{:else if m.s === 'fail'}<Icon k="failed" solid />{:else}<Icon k="plan" />{/if}
    </span><span>{m.t}</span>{#if m.dur}<time>{m.dur}</time>{/if}<Pin m={m.pin} {id} />
  </li>{:else}<span class={['s', m.s, m.u && 'u']} data-p="step:{m.k}" data-pl={m.label}>
    {#if m.s === 'done'}<Icon k="check" />{:else if m.s === 'run'}<Icon
        k="load"
        cls="spin"
      />{:else if m.s === 'fail'}<Icon k="x" />{:else if m.wait}<Icon k="plan" />{/if}{m.short}<Pin m={m.pin} {id} />
  </span>{/if}
