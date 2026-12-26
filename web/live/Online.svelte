<!-- 谁在线，怎么接入 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import Hint from '../ui/Hint.svelte';
  import Icon from '../ui/Icon.svelte';
  import Hookups from './Hookups.svelte';
  import type { OnlineView } from './live.ts';

  let { m }: { m: OnlineView } = $props();
</script>

<div class="hp hk-p">
  <header>
    <h2>在线状态</h2>
    <button class="tbi" data-hp="x" title="关闭 Esc"><Icon k="x" /></button>
  </header>
  <div class="hk-l">
    {#each m.list as x}<button data-lvgo={x.b}>
        <i class={{ on: x.on }}></i><Avatar m={x.who} /><span><b>{x.t}</b><small>{x.d}</small></span><em>{x.st}</em>
      </button>{:else}<Hint t="暂无 agent 接入" />{/each}
  </div>
  <h3>接入 agent</h3>
  <Hint t="接入后，在项目文件夹中照常描述任务即可，agent 开始工作时将自动创建看板" /><Hookups m={m.hooks} /><Hint
    t="在终端中粘贴并运行，仅需安装一次。如需卸载，将 install 改为 uninstall。看板数据保存在 {m.home}，仅存于本机"
  />
</div>
