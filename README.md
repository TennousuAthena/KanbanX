# KanbanX

面向多个 agent 项目的看板。每个项目一块无限白板，agent 通过 MCP 更新进度、提交结果、提出问题；你在网页上查看、回复、调整要求，agent 在执行过程中即可收到。

多个项目同时交由 agent 执行时，难点往往不在执行，而在跟进：来回切换需要重新回忆，搁置数日后细节淡忘，逐渐难以掌握各项目的状况。本看板用于保存并提示这些信息。

![全部看板、一块看板、待处理、更新概览、复核、对话](docs/preview.png)

- **随时了解现状。** 白板显示目标、决策、每个 agent 的当前步骤，以及阻塞的源头。
- **离开后可以接上。** 返回时先说明上次位置、期间的变化和建议优先处理的事项。
- **待决策集中处理。** 选择方案、补充材料、复核 agent 代为作出的决策，回复直接送达 agent。
- **就地追问。** 可针对任意卡片提问，回答注明依据；未记录的内容转交 agent。
- **自由便签。** 可放置在任意位置，支持图片、视频、文件和 Markdown。

面板可分别设置图标和主题色。面板、项目和看板都可归档，恢复入口在左上角的面板菜单中。详见[面板、项目与看板](docs/guide.md#面板项目与看板)。

如仅需预览，用浏览器打开 `demo.html` 即可，该文件可离线使用。

## 文档

- [使用说明](docs/guide.md)：跟进与提醒、视图、对话、便签、缩放与快捷操作
- [真实 agent 测试](docs/testing.md)：Claude Sonnet、GLM、DeepSeek 等模型的实际表现
- [设计说明](docs/design.md)：设计原则与参考资料

## 安装

需预先安装 Node（仅在 26 上测试过）。运行看板无需安装其他依赖。

```sh
git clone git@github.com:TennousuAthena/KanbanX.git
cd KanbanX
```

可选：执行 `npm link` 将 `kanbanx` 注册为全局命令，此后下文的 `node server/board.mjs` 均可简写为 `kanbanx`。如同时对本仓库进行开发，建议另检出一份稳定目录供日常使用（如 `git worktree add --detach ~/.local/share/kanbanx main`），避免切分支或调试影响正在运行的看板。

### 方式一：通过 magpie 统一接入

使用 magpie 统一管理多个 agent 时，运行一条命令即可完成接入：

```sh
# 自动检测本机已安装的常用客户端（Claude Code、Codex、OpenCode、Cursor）并接入
node server/board.mjs install magpie

# 或显式指定要接入的 agent 列表
node server/board.mjs install magpie claude,codex,opencode
```

该命令会自动设置 `--local`（仅本机生效，不随配置同步到其他电脑）和 `router board direct`（确保各 agent 独立进程读取各自的工作目录），并自动为范围内的 Claude Code 与 Codex 补齐执行中钩子（加 `--no-hooks` 可跳过钩子）。如需移除，将 `install` 改为 `uninstall`。

### 方式二：单独接入各客户端

| 客户端 | 命令 |
|---|---|
| Claude Code | `node server/board.mjs install claude` |
| Codex | `node server/board.mjs install codex`，首次启动时输入 `/hooks` 并确认 |
| OpenCode | `node server/board.mjs install opencode` |
| Cursor | `node server/board.mjs install cursor` |
| 仅配置钩子 | `node server/board.mjs install hooks [claude \| codex]`（用于自行配置 MCP 后补充钩子） |
| 其他 | 添加一个本地 MCP，命令为 `node <仓库目录>/server/board.mjs` |

以上客户端均直接指向本机目录，更新代码后无需重新安装；修改配置文件前会在同一位置保留备份，且仅增删看板所需部分。如需移除，将 `install` 改为 `uninstall`。

### 使用与维护

安装后无需单独配置开机常驻服务：看板由 agent 在首次调用时自动拉起，并在代码更新后由下一次会话自动平滑切换至新版本，所有数据持久保存在本机应用数据目录（macOS 为 `~/Library/Application Support/KanbanX`）。

平时在项目文件夹中照常说明任务即可；如需直接查看或管理看板，可使用以下命令（`npm link` 后将 `node server/board.mjs` 替换为 `kanbanx`）：

```sh
node server/board.mjs open     # 拉起服务并打开页面（可在浏览器中安装为独立应用窗口）
node server/board.mjs status   # 查看运行状态
node server/board.mjs restart  # 重启服务
node server/board.mjs stop     # 停止服务
```

如需指定数据目录或端口，可在运行安装命令前设置环境变量 `BOARD_HOME` 与 `BOARD_PORT`，配置会一并写入客户端。

默认演示展示六次真实 agent 运行。任务、输入数据和用户反馈由测试脚本提供，进度、决策和交付内容取自[运行记录](demo/real.json)。开场选择“查看报告”可直接阅读首页改版分析，选择“回放协作”可查看两位 agent 如何完成市集报名。原有模拟项目保留在左上角“真实记录”菜单的“多看板并行”中。

## agent 使用的工具

| 工具 | 用途 |
|---|---|
| `board_open` | 启动、接手或返回时调用。返回目标、已有约束与决策、近期改动 |
| `board_plan` | 将工作拆分为 3 至 7 项，每项均为用户可理解的一件事 |
| `board_update` | 更新进度：开始、当前步骤、当前数值、完成、失败 |
| `board_result` | 提交结果：结论、关键数字、文件、**核对方式与可能的问题** |
| `board_ask` | 提问：选项、代价、推荐方案 |
| `board_wait` | 无其他任务可执行时等待回复，收到后立即继续 |
| `board_decide` | 记录 agent 代为作出的决策，以及用户在对话中确定的事项 |
| `board_tell` | 知会：方案调整、进度延后、费用超出、结果异常等 |
| `board_reply` | 回复评论；多个 agent 协作时用于相互沟通 |
| `board_read` | 查看卡片详情 |

## 消息如何送达

agent 执行任务时不会主动查看新消息，因此设有三种方式：

1. **随工具返回。** agent 每次调用看板工具，返回内容均附带最新的回复与改动。
2. **执行中附带。** Claude Code 与 Codex 支持钩子：每完成一批操作，看板检查一次，如有新消息立即附上；长时间未更新进度时，也在此时提醒。
3. **下一步之前暂缓。** 附带消息后仍无响应，或你要求暂停时，下一步操作会被暂缓，待 agent 处理消息后继续。选择“暂停”后，在恢复之前不再执行任何操作。结果已达到标准但仍未提交时，同样暂缓一次。

结束之前会再次检查：是否有未回复的消息、仍标为“进行中”的任务、已完成但未提交结果的任务，处理完毕后方可结束。

不支持钩子的客户端仅使用第一种方式，说明中要求其至少每五分钟更新一次。

便签同样以上述方式送达。agent 会看到附件的数量与本机路径；读取该便签时，图片直接随结果返回（每次最多 4 张，每张不超过 1.5 MB，超出的提供路径）。agent 正在等待回复时，新便签立即送达。

## 内容规范

agent 提交的内容经过检查后才会显示：

- 标题过长、“已完成”一类空泛表述、文件名和专业术语，会当场提示修改，每次最多两条。你使用过的词语不视为术语。
- 表述要求正式、客观，仅陈述事实，不评价用户，也不提及用户多久未查看。
- 提交数字但未说明核对方式的，要求补充；两个数字相差三成以上的，先要求核实是否存在重复记录或测试数据。
- 不接受评价用户的表述：“你没有说明”自动改为“需求中未说明”，“你一直没有回复”改为“尚未回复”；涉及用户能力的内容要求 agent 修改，写在约束理由中的直接省略。
- 能够计算的由看板自行计算：设有字数限制时由看板统计；数字已达到标准时要求先提交一版；当月未结束即与整月比较时，提示按日均计算；声称已完成但后续任务仍为“待开始”时予以指出。
- 写在标准中的禁止事项移至约束；指代你的“用户”改为“你”；半角标点统一为全角。
- 同一事项再次提交视为更新，不会重复新增。“第 3 折”与“第 4 折”数字不同，视为两项。
- 你填写的内容 agent 不能修改，仅可提出建议。
- 更换 agent 或模型后，可从看板继续：已有决策与待回复的消息均保留。

## 存储与安全

- 数据默认保存在各系统的标准应用数据目录：macOS 为 `~/Library/Application Support/KanbanX`，Linux 为 `${XDG_DATA_HOME:-~/.local/share}/kanbanx`，Windows 为 `%LOCALAPPDATA%\KanbanX`（若旧目录 `~/.agent-board` 已有数据且新目录未建立，会自动沿用）。每块看板一个文件，仅追加写入；可通过环境变量 `BOARD_HOME` 更改位置，`BOARD_PORT` 更改端口（默认 4517）。
- 服务仅监听本机，不访问外部网络。页面与 agent 均需携带密钥，其他网站无法访问。同一台电脑上的其他登录用户可以打开该地址。
- 便签中的图片与文件保存在数据目录的 `media/<看板>/` 下，单个不超过 200 MB。文件名由内容生成，相同内容只保存一份；看板记录中仅保存名称，移动数据文件夹或重启服务不影响显示。SVG 与网页文件无法执行脚本。看板删除满 30 天后，其附件自动清理，仍被使用的除外。
- 上传过程中服务中断时，页面提示尚未上传的文件，重新连接后自动继续，也可手动重试。
- 页面只能读取 agent 已提交且位于其项目文件夹内的文件。网页类结果在沙盒中预览：可加载同一项目内的样式并运行自身脚本，但无法访问看板。
- `node server/board.mjs status` 查看运行状态，`restart` 重启服务，`stop` 停止服务。重新启动后看板内容不受影响，执行中的 agent 会自动重新连接。运行日志（数据目录下的 `service.log`）超过 2 MB 时自动轮转。

## 架构

agent ⇄（MCP，标准输入输出）`server/board.mjs`，每个会话一个进程 ⇄（本机 HTTP）`server/daemon.mjs`，常驻服务，负责保存事件、检查内容、向页面推送 ⇄（SSE）网页。

- **核心仅有一份。** `core/` 负责由事件推算状态、布局与依赖关系，不涉及页面；网页与服务引用同一份代码，两端计算结果一致。
- **服务无第三方依赖。** 自行实现两代 MCP 协议：2026-07-28 版（无需握手，每次请求附带身份）和更早的握手版本。
- **钩子使用同一 MCP 连接**，调用未公开列出的工具 `board_peek`，因此无需另行识别会话。实测每次不足 1 毫秒。
- **服务自动启动与更新。** 首次使用时自动启动；代码更新后，由下一个会话切换至新版本，不影响正在执行的会话。

已知的消息丢失情况：Claude Code 向 Claude 模型传递钩子内容时使用“对话中途的系统消息”，经部分网关转发后，后续对话中会丢失此类消息（本次测试所用的 Claude 线路即属此类）。因此附带消息后若未见响应，将改用暂缓下一步的方式送达。

## 开发

页面使用 TypeScript、Svelte 5 与 Vite，构建后仍为单个可离线使用的 `demo.html`。

```sh
npm install      # 仅开发页面时需要
npm run dev      # 修改后即时查看
npm run build    # 生成 demo.html，修改页面后运行
npm test         # 类型、分层与三套自动检查，不使用模型，约半分钟
npm start        # 启动服务并打开页面
```

`demo.html` 由构建生成但保留在仓库中，演示页与服务使用同一文件；修改页面后请一并提交。

| 位置 | 内容 |
|---|---|
| `core/` | 核心：事件与状态、布局、折叠、依赖关系、待处理事项、摘要、Markdown，以及对话的回答（`answers/`）。各类数据的结构见 `types.ts` |
| `web/` | 页面，见下表 |
| `demo/` | 示例数据、模拟 agent、演示场景、真实运行记录 |
| `server/` | 看板服务。`board.mjs` 为入口（MCP 与命令行），`daemon.mjs` 为后台服务与钩子，`host.ts` 实现各工具与内容检查，`media.mjs` 负责便签附件，`tools.mjs` 为提供给 agent 的说明，`install.mjs` 负责客户端与 magpie 接入 |
| `server/test/` | `check.mjs` 为自动检查，`properties.mjs`、`invariants.mjs` 为随机测试；`run.mjs` 运行真实 agent，`judge.mjs` 评分，题目见 `scenes.mjs`，后两者会消耗模型额度 |
| `scripts/` | `icons.mjs` 生成图标表，`bloub.mjs` 生成形象动画引擎，`real.mjs` 将服务中的看板导入演示页，`layers.mjs` 检查分层，`bench.mjs` 测量核心速度 |
| `.claude-plugin/` | 可选的 Claude Code 插件清单（供按插件方式分发的场景使用） |
| `docs/` | 文档与预览图 |

`web/` 按界面区域划分，逻辑、组件与样式置于同一目录：

| 目录 | 内容 |
|---|---|
| `canvas/` | 白板：镜头、工作线、连线、折叠、拖动、时间轴 |
| `cards/`、`notes/`、`edit/` | 卡片内容、便签与附件、就地编辑 |
| `panels/` | 面板外观、切换、项目归属和归档列表 |
| `wall/` | 全部看板、切换看板、看板与项目管理 |
| `lens/` | 进行中、待处理、阻塞、今日结果、上下游、知会 |
| `views/` | 复核、更新概览、优先事项、引导浏览、帮助 |
| `sidebar/`、`drawer/`、`chat/`、`popover/` | 左栏、右栏、对话、菜单与评论窗 |
| `mates/` | 白板上活动的 agent |
| `ui/` | 图标、按钮、头像、提示等通用零件 |
| `main/`、`store/`、`live/` | 启动与输入、浏览器存储、连接真实服务 |

几项约定：

- **组件只负责显示。** 先由 `xxxView()` 将状态整理为纯数据，再用 `show(元素, 组件, 数据)` 显示；数据未变时整体跳过，因此 agent 频繁更新时页面不会闪烁。移除曾显示组件的元素时使用 `clear()` 或 `drop()`。
- **缩放分三级显示，每级字号固定。** 分界为 45% 与 70%，见 `web/wall/wall.ts` 的 `detail()`；样式中的 `--z` 仅在换级时改变，缩放途中不重新计算字号和折行，否则文字会抖动。远景中每张卡能写几行由 `web/canvas/cards.ts` 的 `fillFar()` 计算。
- **镜头、拖动与连线不经过组件，** 每一帧直接写入元素，以保证流畅。
- **`core/` 不得引用页面代码，** 也不得访问 `document` 等浏览器对象；需由页面完成的事通过 `core/page.ts` 登记。`npm run test:layers` 会检查。
- **样式的先后次序见 `web/styles/index.css`。** 通用零件在前，各区域在后。
- 修改示例内容后，将 `web/main/boot.ts` 中的 `DEMO_NOW` 加一，已打开过页面的用户才会收到载入新示例的提示。

卡片在全部看板中的图标与词由 `core/icons.ts` 的 `glanceOf()` 决定。供 agent 选择的图标见同一文件的 `CARD_ICONS`，增减时一并修改 `server/tools.mjs` 的 `ICONS`，`npm run check` 会核对两者是否一致。

新增图标时，将名称写入 `scripts/icons.mjs`，运行 `npm run icons`；图标用途见 `core/icons.ts`。

## 限制

- 页面关闭时不会发送系统通知，下次打开时才能看到。
- agent 离线时，消息需待其下次启动后送达；暂不支持从页面启动 agent。
- 仅在本机、Node 26 和 Chromium 内核浏览器中测试过。Windows、Linux、较早的 Node、Safari 均未测试；触屏操作仅以模拟方式测试。
- 演示页的附件保存在浏览器中，单个不超过 100 MB；发布在 magpie 中时优先使用其附件库（单个不超过 20 MB，尚未实际验证）。清除浏览器数据后，保存在浏览器中的附件随之丢失。
- 演示页无法预览 HEIC 图片，仅作为文件保存；真实服务在 Mac 上会自动转换预览图。
- 看板缩小至约三分之一时，较矮的卡片和便签可能放不下全部文字，末尾以省略号表示。
- Cursor 仅实现安装，尚未实际运行。
- 演示页的对话默认由看板内容生成回答，发布在 magpie 中时可切换为真实模型。在真实服务的页面上，无法回答的问题会转交 agent。

## 第三方内容

图标来自 [Reicon](https://reicon.dev)，agent 形象来自 [bloub](https://github.com/meowsora/bloub)，均为 MIT 许可，全文见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)，同时包含在 `demo.html` 中。
