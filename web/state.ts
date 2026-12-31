/* 只有页面用得到的状态：开着哪个面板、鼠标在哪、正在做什么动画 */
export const ui: Record<string, any> = {
  notes: true,
  help: false,
  ready: false,
  press: 0,
  minimapDirty: true,
  lines: false,
  hover: null,
  camAnim: null,
  viewRect: null,
  cssCache: {},
  dropTimer: 0,
  downAt: null,
  video: null,
  callsSeen: 0,
  playing: null,
  rawSummary: false, // 看排好版的，还是看 agent 读的原文
  doc: null, // 正在读的文件 { b 看板, id 卡片, i 第几个 }；便签上的附件是 { b, id, mid }
  prev: null,
  quiet: false,
  typedAt: 0,
  brief: null, // { gone }：优先事项正打开着
  round: null, // { ids, i }：正在一块块看
  hereAt: Date.now(), // 你最后一次动它
  lensSeq: 0, // 第几次开关；上一次没收尾的，到点了不许动这一次
  model: null,
  realModel: false, // 页面能不能用上真的模型；现在用没用
  popClosed: { key: '', t: 0 }, // 同一时间只有一个弹层
  pointer: null, // 鼠标指着画布的哪里；不在画布上就是 null
  lastFrame: performance.now(),
  holdTimer: 0, // 触屏：按住不动才拿起来，不然就是在滑动画布
  dragged: false, // 这一下是拖，不是点：松手时手底下可能正好是个链接，别打开它
  noteHover: [], // 鼠标指着哪块看板的哪张便签
  tileDrag: null, // 正在拖动的看板
  zoomShown: '',
  cameIn: false, // 刚从墙上一路放大进来，松手后要摆正
  wallCanvasDirty: true,
  wallHover: null,
  wallMateDown: null,
  wallAllAgents: false,
  camDirty: false,
  camNeedFollow: false,
  hurry: false,
  lens: null, // { k: run|todo|res, all 看全部看板, cur 正在处理的那件, late 稍后的, n 处理了几件, day 看哪几天 }
  tour: null, // { stops: [{ id, say }], i, b 哪块看板, who 谁在讲 }
  viewer: null, // { id 便签, L 图和视频, i 第几个, w h 原来多大, s 放大倍数, x y 离正中多远 }
  switcher: null, // 切换面板 { q 搜索词, cur 高亮的看板, tpl 正在给哪个项目选模板 }
  drawerTab: 'detail',
  theme: '',
};
