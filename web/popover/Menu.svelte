<!-- 右键菜单、下拉菜单。每一项点了做什么记在 board.pop.items 里 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import type { MenuView } from './menu.ts';

  let { m }: { m: MenuView } = $props();
</script>

{#each m.items as x, i}{#if x.h}<div class="mi-h">{x.h}</div>{:else if x.s}<div class="mi-s"></div>{:else}<button
      class={['mi', x.danger && 'danger', x.on && 'on']}
      data-mi={i}
    >
      {#if x.sw}<i class="sw" style="--c:{x.sw}"></i>{:else if x.who}<Avatar m={x.who} />{:else if x.i && x.c}<span
          style="color:{x.c}"
        >
          <Icon k={x.i} />
        </span>{:else if x.i}<Icon k={x.i} />{/if}{x.t}{#if x.k}<kbd>{x.k}</kbd>{:else if x.d}<small>{x.d}</small>{/if}
    </button>{/if}{/each}{#if m.tones}<div class="nt-tones">
    {#each m.tones as x}<button data-ntone={x.k} class={{ on: x.on }} title={x.t} aria-label={x.t}></button>{/each}
  </div>{/if}{#if m.other}<div class="own" style="padding:4px 5px 5px;margin:2px 0 0">
    <label><Icon k="edit" /><input data-re={m.other} placeholder="其他…" autocomplete="off" /></label>
  </div>{/if}
