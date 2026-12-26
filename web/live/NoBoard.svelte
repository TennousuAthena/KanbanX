<!-- 服务里还没有看板时的那一页 -->
<script lang="ts">
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import Hookups from './Hookups.svelte';
  import type { Hookup } from './live.ts';

  let { m }: { m: Hookup[] } = $props();
</script>

<div class="st-m"><Icon k="wall" /></div>
<h2>暂无看板</h2>
<Hint t="请先接入一个 agent，再在项目文件夹中描述任务。agent 开始工作后，看板将显示在此处" />
<div class="hk-s"><Hookups {m} /></div>
