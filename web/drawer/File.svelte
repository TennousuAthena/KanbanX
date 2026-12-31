<!-- 右栏“文件”：结果文件和便签附件都在这里看 -->
<script lang="ts">
  import Avatar from '../ui/Avatar.svelte';
  import FileIcon from '../ui/FileIcon.svelte';
  import Hint from '../ui/Hint.svelte';
  import { html } from '../ui/html.ts';
  import type { FileView } from './file.ts';
  import Icon from '../ui/Icon.svelte';
  import None from '../ui/None.svelte';

  let { m }: { m: FileView } = $props();
</script>

{#if !m}<None ic="file" t="尚未打开文件" />{:else}{const b = $derived(m.body)}
  <div class="rd-hd">
    <span class="rd-f"><FileIcon f={m.f} />{m.f}</span><span class="rd-b">
      {#if m.copy}<button class="btn icon" data-copy="file" title="复制">
          <Icon k="copy" />
        </button>{/if}{#if m.down}<button class="btn icon" data-ndl={m.down} data-id={m.id} title="下载">
          <Icon k="dl" />
        </button>{/if}{#if m.local}<button class="btn icon" data-lvopen="show" title="在文件夹中显示">
          <Icon k="project" />
        </button><button class="btn icon" data-lvopen="open" title="打开" data-why="使用本机程序打开">
          <Icon k="open" />
        </button>{/if}
    </span>
  </div>
  <button class="rd-from" data-focus={m.id}>
    <Avatar m={m.who} /><Icon k={m.ic} />{m.t}<time>{m.at}</time>
  </button>{#if b.k === 'pdf'}<iframe class="rd-pdf" src={b.v} title={m.f}></iframe>{:else if b.k === 'img'}<div
      class="rd-svg"
    >
      <img src={b.v} alt={m.f} />
    </div>{:else if b.k === 'none'}<div class="rd-no">
      <FileIcon f={m.f} />
      <p>{b.t}</p>
      {#if b.path}<code>{b.path}</code>{/if}
    </div>{:else if b.k === 'md'}<div class="md" {@attach html(b.v)}></div>{:else if b.k === 'svg'}<div class="rd-svg">
      {@html b.v}
    </div>{:else if b.k === 'html'}
    {#if b.archived}
      <p class="rd-preview">静态预览，未连接报名服务。</p>
      <iframe class="rd-if" sandbox="" srcdoc={b.v} title={m.f}></iframe>
    {:else}
      <iframe class="rd-if" sandbox="allow-scripts" srcdoc={b.v} title={m.f}></iframe>
    {/if}
  {:else if b.k === 'table'}<div class="md">
      <div class="mt-w">
        <table>
          <thead>
            <tr>
              {#each b.head as x, i}<th style={b.right[i] ? 'text-align:right' : undefined}>{x}</th>{/each}
            </tr>
          </thead><tbody>
            {#each b.rows as r}<tr>
                {#each r as x, i}<td style={b.right[i] ? 'text-align:right' : undefined}>{x}</td>{/each}
              </tr>{/each}
          </tbody>
        </table>
      </div>
    </div>
    {#if b.total > 300}<Hint t="仅显示前 300 行，共 {b.total.toLocaleString()} 行" />{/if}{:else if b.k === 'code'}<pre
      class="mc"
      data-lang={b.lang}><code>{b.v}</code></pre>{/if}{/if}
