<!-- 便签里的附件：图和视频拼成一块，音频和文件一个一行。edit 是正在改 -->
<script lang="ts">
  import FileIcon from '../ui/FileIcon.svelte';
  import Icon from '../ui/Icon.svelte';
  import Pic from './Pic.svelte';
  import type { MediaView } from './view.ts';

  let { m, id, edit = false }: { m: MediaView; id: string; edit?: boolean } = $props();
</script>

{#snippet drop(mid: string, cls: string)}<button class={cls} data-nrm={mid} title="移除附件">
    <Icon k="x" />
  </button>{/snippet}

{#if m.tiles.length}<div class={['np-g', m.cls]} style={m.style || undefined}>
    {#each m.tiles as x (x.id)}{#if x.playing}<div class="np-t on" data-act="none" data-vslot={x.key}></div>{:else}<div
          class={['np-t', x.gone && 'gone', x.video && 'vd']}
          data-mid={x.id}
          data-f={edit ? undefined : 'media:' + x.id}
          data-m={edit ? undefined : x.id}
        >
          <Pic m={x.pic} /><span class="np-no"><Icon k={x.ic} />附件不可用</span>{#if x.more}<button
              class="np-m"
              data-nz={x.id}
              data-id={id}
              title="查看全部附图"
            >
              +{x.more}
            </button>{/if}{#if edit}{@render drop(x.id, 'np-x')}{:else if !x.more}{#if x.video}<button
                class="np-p"
                data-nv={x.id}
                data-id={id}
                title="播放"
              >
                <Icon k="play" />
              </button>{#if x.len}<time>{x.len}</time>{/if}{/if}<button
              class="np-z"
              data-nz={x.id}
              data-id={id}
              title="查看大图"
              data-why={x.name}
            >
              <Icon k="fit" />
            </button>{/if}
        </div>{/if}{/each}
  </div>{/if}{#if m.rows.length}<div class="np-fs">
    {#each m.rows as x (x.id)}{#if x.audio}<div class={['np-f np-a', x.on && 'on']} data-ak={x.key}>
          <button class="np-pl" data-na={x.id} data-id={id} title="播放、暂停">
            <Icon k={x.on ? 'pause' : 'play'} />
          </button><span>
            <b title={x.full}>{x.name}</b><button class="np-bar" data-nseek={x.id} data-id={id} title="调整播放位置">
              <i style="width:{x.at}%"></i>
            </button>
          </span><time>{x.time}</time>{@render tail(x.id)}
        </div>{:else}<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div
          class={['np-f', !edit && 'go']}
          data-nf={edit ? undefined : x.id}
          data-id={edit ? undefined : id}
          role={edit ? undefined : 'button'}
          tabindex={edit ? undefined : 0}
        >
          <FileIcon f={x.full} /><span>
            <b title={x.full} data-why={edit ? '' : '点击打开'}>{x.name}</b><small>{x.meta}</small>
          </span>{@render tail(x.id)}
        </div>{/if}{/each}
  </div>{/if}

{#snippet tail(mid: string)}{#if edit}{@render drop(mid, 'mini')}{:else}<button
      class="mini"
      data-ndl={mid}
      data-id={id}
      title="下载"
    >
      <Icon k="dl" />
    </button>{/if}{/snippet}
