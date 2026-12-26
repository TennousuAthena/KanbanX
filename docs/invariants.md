# KanbanX 隐含不变量、形式化证明与反例报告

本文档列出 KanbanX 前端引擎与服务端中隐含的 **15 条核心不变量**（I1–I15），给出形式化谓词、证明思路（结构归纳、代数证明或模型检验），以及在基线 `HEAD` 中找到的全部 **11 个真实反例** 与修复方案。

自动化验证入口：
- 不变量模型检验与差分模糊测试：`npm run test:inv`（[invariants.mjs](../server/test/invariants.mjs)）
- 历史 Bug 属性测试：`npm run test:prop`（[properties.mjs](../server/test/properties.mjs)）
- 集成回归测试：`npm run check`（[check.mjs](../server/test/check.mjs)，120 项）

---

## I1 — 事件溯源确定性与检查点等价性
- **谓词**：对任意日志前缀 `LOG[0..k]`，`project(k)` 与从 `emptyState()` 逐条执行 `apply` 得到的 `refProject(k)` 在所有可枚举字段上完全相等；相同日志在任意跳转、前进/后退回放顺序下结果一致。
- **证明**：
  - 基础情况：`k < 0` 时均返回 `emptyState()`。
  - 归纳假设：检查点 `cps.get(c)` 存放 `refProject(c)` 的不可变深拷贝（`cloneState`）。
  - 归纳步：从最近检查点 `c <= k` 拷贝新状态 `s = cloneState(cps.get(c))`，依次执行 `apply(s, LOG[c+1..k])`。因 `apply` 对相同 `(s, e)` 是确定性的且检查点自身永不就地修改，故 `s ≡ refProject(k)`。若 `k === LOG.length - 1` 且 `LOG` 与 `ALL_LANES` 未变，尾状态 `S` 亦由相同序列构造。
- **验证**：差分模糊测试随机回放与随机顺序读取 200+ 次，均与 `refProject(k)` 逐键等价。

## I2 — 卡片–工作线–自由便签划分不变量
- **谓词**：对任意状态 `s = project(k)`：
  1. `∀c ∈ s.cards`: `c.free ⟹ (c.kind === 'note' ∧ ∀l: c.id ∉ s.lanes[l])`；
  2. `∀c ∈ s.cards`: `¬c.free ⟹ (∃!l: c.id ∈ s.lanes[l] ∧ c.lane === l)`；
  3. `∀l, id ∈ s.lanes[l]`: `id ∈ s.cards ∧ count(s.lanes[l], id) === 1`。
- **基线反例（已修复）**：
  - **C1**：`apply('place')` 未先调用 `laneRemove(s, c.id)`。重复 `place` 同 ID 卡时，`s.lanes[l]` 出现重复 ID，违反 (2)(3)。
  - **C2**：`apply('restore')` 当 `e.lane` 非空时未显式重置 `c.free = false`，导致卡片同时 `free: true` 且位于 `s.lanes[e.lane]`；且 `C` 与 `e.card` 均缺 `hist` 时抛出 `TypeError`。
  - **C3**：`apply('edit')` / `apply('update')` 将 `free: true` 的便签改为 `kind: 'plan'` 时（如 `convertNote` 两条事件之间），在中间状态出现非便签的 `free: true` 卡片。
- **修复与归纳证明**：
  - 在 `place` 插入前先执行 `laneRemove(s, c.id)`；
  - 在 `update`/`edit` 后统一执行 `fixFree(C)`：若 `C.free && C.kind !== 'note'` 则 `seat(s, C)` 并移入 `s.lanes[C.lane]`，若 `C.free` 则确保从所有工作线移除；
  - 在 `restore` 中，`e.lane` 为真时显式 `c.free = false` 并删除 `c.x/c.y`；`!e.lane && c.kind === 'note'` 时显式 `c.free = true`；
  - `hist` 拼接前做数组回退保护。对其余所有 18 种事件逐一检查，均不改变 `(c.free, c.kind, c.lane, s.lanes)` 关系，故对所有合法事件序列成立。

## I3 — 连线引用完整性与无自环
- **谓词**：`∀e ∈ s.edges`: `e.from ∈ s.cards ∧ e.to ∈ s.cards ∧ e.from ≠ e.to`。
- **基线反例（已修复）**：
  - **C4**：`apply('link')` 与 `apply('restore')` 允许 `e.from === e.to`，会产生单节点自环。
- **修复与证明**：
  - `place`/`update`/`edit` 不删除卡片；`remove` 删除所有 `from === e.id || to === e.id` 的边；
  - `link` 与 `restore` 显式要求 `s.cards[from] && s.cards[to] && from !== to`；
  - `relink` 仅交换 `(from, to)`，保持两头存在性与 `from !== to`。归纳得证。

## I4 — 折叠划分完备性（`foldsOf`）
- **谓词**：对每条工作线 `l ∈ ALL_LANES`，令 `vis(l)` 为 `flow[l]` 中 `k === 'card'` 的卡片 ID 集合，`grp(l)` 为所有折叠项 `ids` 的并集。则 `vis(l) ∩ grp(l) = ∅` 且 `vis(l) ∪ grp(l) = { id ∈ s.lanes[l] | id ∈ s.cards }`，无重复、无丢失。
- **基线反例（已修复）**：
  - **C5**：`core/folds.ts` 的 `anchor` 分支在 `continue;` 前未处理 `aside`（`parked: true` 的卡片）。一旦目标列存在搁置卡片，该卡片被静默丢弃。
- **修复与证明**：在 `anchor` 分支 `continue;` 前补上 `if (aside.length) pack(out, k, aside, 'z');`。其余分支分别对 `head`、`plans`、`aside` 执行互斥 `lay`/`pack`，每个元素恰好归入 `one(id)` 或一个 `stack/bar` 的 `ids`。

## I5 — 依赖图环检测完备性与可达性一致性（Tarjan SCC）
- **谓词**：在等待图 `G.wait` 上，节点 `v` 属于 `G.ring` 当且仅当 `v` 位于某条有向环上（包含 8 字形相交环）；`downstream(s, id)` 等于沿 `FLOW` 边可到达的所有 `activity`/`result` 节点集合。
- **基线反例（已修复）**：
  - **C6**：原 DFS 环检测判断 `if (!ring.some(y => inLoop.has(y)))`，且 `seen[x] === 2` 后不再重入，在相交环（8 字环）或共享节点的多环图中会漏标第二个环；且 `B.gr` 缓存键为 `LOG.length + '/' + HIST`，在跨快照调用时会返回过期图；`downstream` 在 BFS 内线性扫描全量边，复杂度 `O(V·E)`；`web/popover/rel.ts` 中 `v === 'front'` 选错提示文案。
- **修复与证明**：
  - 改用标准 **Tarjan 强连通分量算法**（`O(V + E)`）：节点 `v` 位于有向环上 ⟺ `v` 所属 SCC 大小 `≥ 2`（或存在自环）。Tarjan 定理保证所有 SCC 被精确划分，绝无漏报。
  - 缓存改用 `WeakMap<state, { rev, lanes, g }>`，配合非枚举 `s._rev` 杜绝跨快照脏读。
  - `downstream(s, id)` 基于 `G.down[x]` 做 BFS（`O(V + E)`），精确覆盖 `FLOW` 边传递闭包。
  - `reaches(s, a, b)` 同时跟踪 `依赖`/`卡住` 边与 `waitFor` 字段；`relChoose` 对 `wait` 与 `front` 均正确报告循环依赖提示。

## I6 — 撤销/重做状态恢复一致性
- **谓词**：单张卡片 `snap = snapshot(id)` 后经任意修改/删除，再执行 `restore` 事件，卡片内容、所在工作线及两头仍存在的合法关联边被恢复，且不破坏 I2 与 I3。
- **边界说明**：若在撤销前其他卡片对本卡新建了边，`restore` 会按快照替换该卡全部关联边（符合单卡快照语义，但若并发修改其他卡则需以多步逆操作撤销）。

## I7 — `setHTML` DOM 结构等价性与大列表无退化

页面大部分已由 Svelte 组件绘制，`setHTML`（`web/ui/patch.ts`）现仅用于排版后的 Markdown。

- **谓词**：任意 `setHTML(el, html)` 后，子节点的标签、属性、文本顺序与全新解析 `html` 严格一致（除受保护的输入焦点与运行时类）；对任意长度 `M, Q` 的列表均按 `O(M + Q)` 键/签名对齐，不出现全量销毁重建。
- **基线反例（已修复）**：
  - **C7**：原 `ptKids` 在 `M * Q > 60000`（如 >245 项）时放弃全部对齐（`to` 全为 `-1`），导致整表卸载重建并丢失 DOM 状态；且时间复杂度为 `O(M·Q)`。
- **修复与验证**：改写为基于显式键（`data-ref`/`data-k`/`data-id`/`data-key`/`data-edge`/`id`）与签名桶（FIFO `Map`）的 `O(M + Q)` 对齐器，并用 `putBefore` 保序移动节点。已在 `server/test/invariants.mjs` 对 500 组随机变更（含 320 项大列表）做完整 DOM 差分检验。

## I8 — `diffParts(a, b)` 精确字符串还原
- **谓词**：对任意字符串 `a, b`，设 `{ a: a0, i, j, del, add } = diffParts(a, b)`，则：
  - `a0.slice(0, i) + del + a0.slice(a0.length - j) === a`
  - `a0.slice(0, i) + add + a0.slice(a0.length - j) === b`
  - 且 `0 <= i`, `0 <= j`, `i + j <= min(|a|, |b|)`。
- **代数证明**：
  - 第一段循环保证 `i` 为满足 `a[0..i) = b[0..i)` 的公共前缀长度且 `i <= min(|a|, |b|)`。
  - 第二段循环受 `j < |a| - i && j < |b| - i` 限制，保证后缀与前缀不重叠（`i + j <= min(|a|, |b|)`），且 `a[|a|-j..|a|) = b[|b|-j..|b|)`。
  - 于是 `del = a[i..|a|-j)`、`add = b[i..|b|-j)`，代入两式恒等（含 `j = 0` 时 `slice(length) === ''`）。∎

## I9 — Markdown 行内排版（`mdi` / `md`）XSS 安全性
- **谓词**：对任意不可信字符串 `x`，`mdi(x)` 与 `md(x)` 输出不包含原始 `<script`、未转义属性事件 `on*=`、`javascript:`/`data:`/`vbscript:` 链接或占位符 `\u0000` 注入。
- **证明**：
  - 先剔除 `\u0000`（`md` 同时剔除 `\u0001`），防止伪造占位符索引。
  - 所有行内代码与转义字符均经 `esc()` 后才存入 `keep[]`；随后整串执行 `esc()`（将 `< > & " '` 全部实体化）。
  - 仅允许 `https://`、`http://`、`mailto:` 或内部卡片引用生成 `<a>`，外部属性均位于已转义双引号内。
  - 占位符回填至多 3 轮，且 `keep[]` 仅含受控标签与已转义内容。∎

## I10 — `parseWhen(q, now)` 未来有限时间戳后置条件
- **谓词**：对任意输入 `q` 与有限时间戳 `now`：`r = parseWhen(q, now)` 非空 ⟹ `Number.isFinite(r.at) ∧ r.at > now ∧ typeof r.rest === 'string'`。
- **基线反例（已修复）**：
  - **C8**：`"0分钟后"` / `"0天后"` 返回 `at === now`（不严格大于）；`"十三点"` 中 `cn('十三')` 为 `NaN` 导致返回 `at: NaN`；`"半点"` 传入 `setHours(0.5, 0)` 被截断为 `0:00`；`"半天后"` `Math.round(0.5)` 误算为 1 天；`"99月99日"` 静默顺延至未来日期。
- **修复与验证**：拒绝 `n <= 0` 相对偏移；`n < 1` 按比例换算毫秒（半天 = 12 小时）；完整支持中文小时 `十[一二三四五六七八九]?` / `二十[一二三]?` 且禁将 `半` 匹配为小时；严格校验 `0 <= h <= 23`、`0 <= mi <= 59` 与日历滚动（`d.getMonth() === mo - 1 && d.getDate() === da`）；出口显式保证 `Number.isFinite(r) && r > now`。

## I11 — 镜头坐标往返与锚点不动点
- **谓词**：
  1. `uFromCam()` 后紧跟 `camFromU()` 满足 `|CAM'.x - CAM.x| < 1e-6`, `|CAM'.y - CAM.y| < 1e-6`, `|CAM'.z - CAM.z| < 1e-9`（`T.s > 0`）。
  2. `zoomAt(sx, sy, nz)` 在未触发夹紧时保持屏幕点 `(sx, sy)` 对应的世界坐标 `(wx, wy)` 不变。
- **代数证明**：
  - `uFromCam`: `U.z = z/s, U.x = x - (z/s)T.x`。代回 `camFromU`: `z' = (z/s)s = z`, `x' = x - (z/s)T.x + (z/s)T.x = x`。
  - `zoomAt`: `wx = (sx - x)/z`, 设 `x' = sx - wx*nz`, 则 `(sx - x')/nz = wx`。∎

## I12 — 布局几何不重叠与有限正尺寸
- **谓词**：`layout(s)` 后，任意相邻工作线满足 `LB[k_{i+1}].y >= LB[k_i].y + LB[k_i].h`；同一非折叠工作线内相邻可见项满足 `x_{j+1} >= x_j + w_j`；所有 `POS[id].w > 0 && nh(id) > 0`。
- **证明**：`layout` 按 `LANE_KEYS` 顺序累计 `ly += LB[k].h + LGAP`（`LGAP = 50 > 0`）；行内按 `x += w + (grip ? 12 : GAP)`（`GAP = 26 > 0`）；`cardW` 与 `nh` 均有正下界。∎

## I13 — `zi(s)` 字数统计非负性与拼接单调性
- **谓词**：`zi('') === 0`；`∀s: zi(s) >= 0`；`∀a, b: zi(a + ' ' + b) === zi(a) + zi(b)`（按空格分隔后独立计数）。
- **证明**：正则 `/[A-Za-z0-9][\w.,%:/-]*|[^\sA-Za-z0-9]/g` 不跨越空白字符，故空格两侧匹配集合完全不相交且个数可加；非负性由数组长度 `>= 0` 保证。∎

## I14 — `cardView(c)` 全函数性（无未捕获异常）
- **谓词**：对任意合法状态 `s` 中经 `apply` 构造的卡片 `c`，`cardView(c)`（`web/cards/view.ts`）正常返回可序列化的数据而不抛异常。
- **基线反例（已修复）**：
  - **C9**：`question` 卡片无 `options`（如仅含 `need` 或空提问）时，`optsShown(c)` 调用 `c.options.map(...)` 抛出 `TypeError`。
- **修复**：读取选项处统一改为 `(c.options || [])`。

## I15 — 服务端路径边界、样式沙盒与媒体完整性
- **谓词**：
  1. `inside(root, f)` 对任意含 `..`、编码斜杠、绝对路径、兄弟前缀（`/root2`）、空字节的输入均返回 `null`；
  2. `withCss(html, find)` 不内联外链/协议 URL 且转义 `</style` 防止标签逃逸；
  3. `mediaStore` 文件名为内容 SHA-256 前 24 位十六进制指纹 + 安全扩展名；响应携带 `nosniff`、`immutable` 与严格 `CSP`（SVG/网页均带 `sandbox`）；RFC 9110 `Range` 越界返回 `416`。
- **证明**：`path.relative(realRoot, realTarget)` 非空且不以 `..` 开头且非绝对路径，彻底免疫兄弟前缀与符号链接逃逸；`withCss` 正则过滤 `^[a-z][\w+.-]*:|//` 并替换 `<\/(?=style`；媒体哈希与 `serve()` 边界校验已在 `properties.mjs` 与 `check.mjs` 中通过随机测试验证。∎

---

## 补充说明：基线发现的其他两项改进
- **C10**：`apply()` 新增非枚举 `s._rev` 递增计数器，配合 `WeakMap` 索引使派生缓存（`graphOf`、`idxOf`、`foldsOf`、`agentSummary`、`inboxItems`）零脏读且无需全量重算。
- **C11**：`core/graph.ts` 的 `downstream`、`core/crits.ts` 的 `critState` 等派生计算统一对已删除卡片的悬空引用（`waitFor`/`tells`/`calls`）做安全跳过。
