<h1 align="center">
  <img src="docs/brand/KanbanX.png" width="112" height="112" alt=""><br>
  KanbanX
</h1>

<p align="center"><a href="README.md">English</a> · 简体中文</p>

面向多个并行 agent 项目的本地无限白板与 MCP 服务。agent 通过 MCP 上报进度、提交结果、提出问题；你在网页上查看、回复、调整要求，agent 在执行过程中即可收到。

多个项目同时交由 agent 推进时，难点往往不在执行，而在跟进：频繁切换需要重新回忆，搁置数日后细节淡忘，逐渐脱离掌控。KanbanX 将项目状态、变化与待决策事项集中呈现。

![全部看板、一块看板、待处理、更新概览、复核、对话](docs/preview.png)

- **随时了解现状。** 在同一块白板查看目标、约束、决策、每个 agent 的当前步骤及阻塞源头。
- **离开后快速接上。** 返回时优先说明上次位置、期间变化以及建议先处理的看板。
- **待决策集中处理。** 选择方案、补充材料、复核 agent 代为作出的决策，回复直接送达运行中的 agent。
- **就地追问。** 可针对任意卡片提问并注明依据；白板未记录的内容自动转交负责的 agent。
- **自由便签与多面板。** 便签支持图片、视频、文件与 Markdown；支持多面板主题色与归档管理。

> 如仅需体验，用浏览器直接打开 [`demo.html`](demo.html) 即可，内置六次真实 agent 运行记录，完全离线可用。

## 交给 AI 直接部署

将以下提示词发给 Claude Code、Codex、OpenCode、Cursor 等任意编程 agent（需 **Node 26+**，运行零依赖）：

```text
请帮我在本机部署 KanbanX（仓库：https://github.com/TennousuAthena/KanbanX.git）。
1. 检查本机 Node 版本（需 26+，运行无需 npm install）。
2. 将仓库克隆到独立稳定目录（如 ~/.local/share/kanbanx；若本机已有仓库则直接复用）。
3. 如果本机安装了 magpie，运行 `node server/board.mjs install magpie` 统一接入；否则按我使用的客户端运行 `node server/board.mjs install <claude|codex|opencode|cursor>`。
4. 可选配置 `kanbanx` 全局命令（`npm link` 或软链 `server/board.mjs` 到 `~/.local/bin/kanbanx`），最后运行 `node server/board.mjs open` 打开并验证。
无需配置系统开机常驻服务，KanbanX 会在 agent 调用时按需自动拉起。
```

## 手动安装

```sh
git clone https://github.com/TennousuAthena/KanbanX.git
cd KanbanX

# 通过 magpie 统一接入：
node server/board.mjs install magpie

# 或单独接入客户端（claude | codex | opencode | cursor）：
node server/board.mjs install claude

# 打开页面（也可直接在项目目录中启动 agent，服务会自动拉起）：
node server/board.mjs open
```

执行 `npm link` 后可将 `node server/board.mjs` 简写为 `kanbanx`；卸载时将 `install` 改为 `uninstall`。

## 文档

| 文档 | 内容 |
|---|---|
| [详细文档（中文）](docs/reference.zh-CN.md) | 完整安装与 magpie/客户端配置、MCP 工具、消息送达与钩子、内容规范、存储安全、架构、开发指南与限制 |
| [Full Reference (EN)](docs/reference.md) | Complete English technical and development reference |
| [使用说明](docs/guide.md) | 跟进与提醒、视图、对话、便签、多面板、缩放与快捷操作 |
| [真实 agent 测试](docs/testing.md) | Claude Sonnet、GLM、DeepSeek 等模型的实测结果 |
| [设计说明](docs/design.md) | 设计原则与参考资料 |
| [不变量与验证](docs/invariants.md) | 核心不变量、反例与自动化检验说明 |

## 许可证

KanbanX 采用 [Apache 许可证 2.0 版](LICENSE)。

[Reicon](https://reicon.dev) 界面图标、[bloub](https://github.com/meowsora/bloub) 的 agent 形象和 [Svelte](https://svelte.dev) 运行时保留各自的 MIT 许可，详见[第三方许可声明](THIRD_PARTY_NOTICES.md)。离线版 `demo.html` 内含全部许可证原文。
