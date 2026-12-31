import type { Panel } from '../../core/panels.ts';

export const panelIcons = [
  ['Layers', '图层'],
  ['Folder', '文件夹'],
  ['Kanban', '看板'],
  ['CodeSquare', '开发'],
  ['Flask', '实验'],
  ['BookOpen', '阅读'],
  ['Chart2', '数据'],
  ['DocumentText', '文稿'],
  ['Rocket', '火箭'],
  ['Calendar', '日历'],
  ['Users', '团队'],
  ['Wallet', '财务'],
  ['Star', '收藏'],
  ['Home2', '家庭'],
];
export const panelColors = [
  ['#454954', '石墨'],
  ['#4b4fd6', '靛蓝'],
  ['#1475bc', '蓝色'],
  ['#087e70', '青绿'],
  ['#52812d', '草绿'],
  ['#bc5a13', '橙色'],
  ['#ba3d65', '玫红'],
  ['#8750bd', '紫色'],
];

export const panelIcon = (p: Pick<Panel, 'icon'>) =>
  panelIcons.find(([key]) => key === p.icon)?.[0] || panelIcons[0][0];
export const panelColor = (p: Pick<Panel, 'color'>) =>
  typeof p.color === 'string' && /^#[a-f\d]{6}$/i.test(p.color) ? p.color.toLowerCase() : panelColors[0][0];

// 自选颜色也要保证按钮文字和图标有足够的对比度。
export function onColor(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(color.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff';
}
