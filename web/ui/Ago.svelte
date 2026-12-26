<!-- 过了多久。每秒由 bind.ts 里的计时器改字 -->
<script lang="ts">
  import type { AgoView } from './views.ts';

  let { m }: { m: AgoView } = $props();
</script>

<span data-since={m.at} data-sp={m.sp ? 1 : undefined}>{m.t}</span>
