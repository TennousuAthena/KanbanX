import { RELS } from '../../core/actions.ts';
import { board } from '../../core/context.ts';
import { SRC, SRC_RANK } from '../../core/graph.ts';
import { icon } from '../../core/icons.ts';
import { $ } from '../dom.ts';
import { commitEdit } from '../edit/form.ts';
import { closePop } from '../popover/pop.ts';
import { LEGEND } from '../sidebar/inbox.ts';
import { ui } from '../state.ts';
import { WHY } from '../ui/notes.ts';
import { closeSwitch } from '../wall/switcher.ts';

/* ---------- 说明：每种卡、每种线是什么，和快捷键 ---------- */
const KEYS = [
  [
    '查看',
    [
      ['双击', '以指针为中心放大，最大时返回全貌'],
      ['⌥ 双击', '缩小'],
      ['/', '打开对话，就选中的卡片提问'],
      ['F', '逐级缩小：局部、全貌、全部看板'],
      ['⌘ + / −', '放大、缩小'],
      ['⌘0', '恢复至 100%'],
      ['1 2 3 4', '进行中、阻塞、待处理、今日结果'],
      ['R', '上下游：以选中的卡片为中心'],
      ['G', '始终显示全部关联'],
      ['⌘K', '搜索看板与卡片'],
      ['← →', '引导浏览时切换上一张、下一张'],
      ['T', '显示或隐藏注释'],
      ['Esc', '退出、取消'],
    ],
  ],
  [
    '编辑',
    [
      ['右键', '新建便签、粘贴、添加图片等'],
      ['双击卡片', '放大到该卡片；已看清时进入编辑'],
      ['E', '编辑选中的卡片'],
      ['C', '评论'],
      ['L', '查看、添加、解除关联'],
      ['[  ]', '前移、后移一位'],
      ['P', '暂停、继续'],
      ['⌫', '删除'],
      ['⌘Z', '撤销'],
    ],
  ],
  [
    '便签',
    [
      ['N', '在指针处新建'],
      ['⌘V', '粘贴图片、文字或文件'],
      ['⌘C', '复制选中的便签'],
      ['拖动', '放到任意位置'],
      ['⌥ 拖动', '复制一张'],
      ['↑ ↓ ← →', '微调位置，按住 ⇧ 幅度更大'],
      ['右下角', '拖动调整宽度，双击恢复自动'],
      ['⌘B ⌘I', '书写时加粗、斜体'],
    ],
  ],
  [
    '切换看板',
    [
      ['B', '返回上一个看板；依次查看时进入下一个'],
      ['⌥ ← →', '切换相邻看板'],
      ['⌥ ↑ ↓', '切换项目'],
      ['⌥ 1–9', '打开第 1 至 9 个看板'],
    ],
  ],
];

export function openHelp() {
  if (ui.help) {
    closeHelp();
    return;
  }
  if (board.edit) commitEdit();
  closePop();
  closeSwitch();
  ui.help = true;
  const row = (i, t, d, c) =>
    `<div class="hp-r"><span style="color:${c}">${icon(i)}</span><b>${t}</b><span>${d}</span></div>`;
  $('#help').innerHTML =
    `<div class="hp"><header><h2>帮助</h2><button class="sw-t${ui.notes ? ' on' : ''}" data-notes="1" role="switch" aria-checked="${ui.notes}">显示注释<i></i></button><button class="tbi" data-hp="x" title="关闭 Esc">${icon('x')}</button></header><div class="hp-b">` +
    `<section><h3>卡片</h3>${LEGEND.map(([k, t, c]) => row(k, t, WHY[t], `var(${c})`)).join('')}${row('failed', '出错', WHY.出错, 'var(--warn)')}<h3>拖动操作</h3>${[
      ['flip', '左右拖动', '调整执行顺序'],
      ['send', '拖到其他工作线', '转交任务，保留已完成的步骤'],
      ['rel', '停留在卡片上', '设为前置任务或参考'],
      ['note', '便签', '可放在任意位置，松开即停留'],
    ]
      .map(([i, t, d]) => row(i, t, d, 'var(--ink3)'))
      .join('')}</section>` +
    `<section><h3>跟进与提醒</h3>${[
      ['history', '更新概览', '上次位置、期间更新、建议优先处理的事项'],
      ['tour', '优先事项', '多个看板的建议查看顺序及原因'],
      ['check2', '复核', '尚未确认的决策与需再次确认的事项'],
      ['today', '关注级别', '查看频率，以及何时需要确认'],
      ['later', '设置提醒', '指定时间、任务完成或内容更新时提醒'],
      ['park', '搁置、归档', '期间不发送通知，可随时恢复'],
    ]
      .map(([i, t, d]) => row(i, t, d, 'var(--ink3)'))
      .join(
        '',
      )}<h3>关联</h3>${RELS.map(([r, t]) => row(r, t, WHY[r], 'var(--ink3)')).join('')}<h3>受阻原因</h3>${['ask', 'need', 'fail', 'quiet', 'loop', 'ext', 'paused'].map((k) => row(SRC[k][0], SRC[k][1], { ask: '存在疑问，需要作出选择', need: '缺少需由你提供的材料', fail: '多次尝试后仍未成功', quiet: '较长时间没有更新', loop: '任务相互等待，解除任意一处即可', ext: '等待审核、供货等外部环节', paused: '任务已手动暂停' }[k], SRC_RANK[k] > 1 ? 'var(--ink3)' : 'var(--q)')).join('')}<h3>Agent 形象</h3>${[
      ['activity', '跳动', '进行中'],
      ['question', '带问号', '等待决策'],
      ['wait', '半闭眼', '等待其他任务'],
      ['idle', '手持咖啡', '空闲'],
      ['paused', '闭眼', '已暂停'],
    ]
      .map(([i, t, d]) => row(i, t, d, 'var(--ink3)'))
      .join('')}</section>` +
    `<section>${KEYS.map(([h, a]) => `<h3>${h}</h3>${a.map(([k, d]) => `<div class="hp-k"><kbd>${k}</kbd><span>${d}</span></div>`).join('')}`).join('')}</section></div></div>`;
  $('#help').hidden = false;
}

export function closeHelp() {
  ui.help = false;
  $('#help').hidden = true;
  $('#help').innerHTML = '';
}
