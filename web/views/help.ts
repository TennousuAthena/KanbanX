import Help from './Help.svelte';
import { app, board, allBoards } from '../../core/context.ts';
import { demoBackground } from '../../demo/background.ts';
import { $ } from '../dom.ts';
import { commitEdit } from '../edit/form.ts';
import { closePop } from '../popover/pop.ts';
import { ui } from '../state.ts';
import { clear, show } from '../ui/show.svelte.ts';
import { closeSwitch } from '../wall/switcher.ts';

/* ---------- 说明：每种卡、每种线是什么，和快捷键 ---------- */
export const KEYS: [string, [string, string][]][] = [
  [
    '查看',
    [
      ['单击卡片', '放大并显示详情，Esc 返回原位置'],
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
      ['S', '收起或展开左栏'],
      ['H', '固定或自动隐藏顶栏'],
      ['Esc', '退出、取消'],
    ],
  ],
  [
    '编辑',
    [
      ['右键', '空白处新建、粘贴；卡片上显示全部操作'],
      ['双击卡片', '进入编辑'],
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
      ['面板菜单', '设置图标和主题色，归档或恢复面板'],
      ['⌘K', '归档和恢复项目、看板'],
      ['⌥ ⇧ ← →', '切换相邻面板'],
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
  show($('#help'), Help, {
    notes: ui.notes,
    background:
      app.live || (app.mode === 'wall' && allBoards().every((b) => b.story === 'free'))
        ? null
        : demoBackground(app.mode === 'wall' ? null : board),
  });
  $('#help').hidden = false;
}

export function closeHelp() {
  ui.help = false;
  $('#help').hidden = true;
  clear($('#help'));
}
