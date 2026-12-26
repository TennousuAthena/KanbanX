/* =========================================================
   agent 的样子：bloub 的小家伙，一人一个造型、一个颜色。
   头像是定格的脸；白板上那只是活的，干活、等你、等别人、发呆、睡觉，各有各的样子。
   弹、跳、压扁是样式动画，由浏览器合成，不占主线程；眼神在主循环里算，大家赶在同一拍重画
   ========================================================= */

export const LOOKS = [
  'octopus',
  'ghost',
  'cloud',
  'triangle',
  'jellyfish',
  'droplet',
  'squircle',
  'hexagon',
  'diamond',
  'pentagon',
  'pebble',
  'capsule',
  'circle',
  'square',
];

export const LOOK_ZH = {
  octopus: '章鱼',
  ghost: '幽灵',
  cloud: '云',
  triangle: '三角',
  jellyfish: '水母',
  droplet: '水滴',
  squircle: '方圆',
  hexagon: '六边',
  diamond: '菱形',
  pentagon: '五边',
  pebble: '石子',
  capsule: '胶囊',
  circle: '圆',
  square: '方块',
};

/* 示例里的 agent 造型和分工有点关系：写作是墨滴，讲稿是云，后端是胶囊 */
const SHAPE_OF = {
  data: 'octopus',
  exp: 'ghost',
  lit: 'squircle',
  write: 'droplet',
  fig: 'pebble',
  cite: 'hexagon',
  say: 'cloud',
  ppt: 'square',
  web: 'squircle',
  api: 'capsule',
  qa: 'octopus',
  art: 'jellyfish',
  law: 'pentagon',
  way: 'triangle',
  book: 'cloud',
};

/* 自己挑过的优先，剩下的挑这个看板里没人用的 */
export function shapesFor(agents) {
  const out = {},
    used = new Set();
  for (const a of agents) {
    const s = a.shape || SHAPE_OF[a.id];
    if (LOOK_ZH[s]) {
      out[a.id] = s;
      used.add(s);
    }
  }
  for (const a of agents)
    if (!out[a.id]) {
      const s = LOOKS.find((x) => !used.has(x)) || LOOKS[agents.indexOf(a) % LOOKS.length];
      out[a.id] = s;
      used.add(s);
    }
  return out;
}
