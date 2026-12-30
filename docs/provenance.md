# Source and asset notes · 来源与素材说明

## 简体中文

这是项目自制的、借助 AI 编写的源码。像素办公室是一种展示思路，并非对其他游戏、网站或素材包的移植。没有从参考项目复制图块、地图、角色、字体或代码，也没有套用参考项目的许可。

| 内容 | 来源与分发边界 |
| --- | --- |
| 地板、光影、地毯 | `app/app/office.js` 的 `furniture` 在 Canvas 上逐行画错缝矩形和伪随机纹理，无外部地砖或图集。 |
| 天际线、窗、星云、标牌 | 同文件的 `skyline` 和内嵌点阵字形组成，标牌仅画所需的五个字母，无字体文件。 |
| 机器人、工位、气泡、电脑、柜架、鱼缸、花草、猫、沙发、挂饰 | 同文件中的绘图函数、颜色表、逐行字符图和形状组合。没有图片、音效、模型或第三方精灵。 |
| 页头标志、头像、导航与工具图标、卡片 | `index.html`、`main.js` 中自绘内联 SVG 和 `main.css`。不是平台商标图形，不依赖图标包。 |
| 正文和等宽字 | CSS 按设备可用性选择本地字体。例如 Inter、Segoe UI、苹方、微软雅黑、Noto Sans CJK SC、Consolas 以及通用字体族。没有下载、嵌入、随包分发或重新授权字体。 |
| 报告、双语词条和样例 | 本项目编写，中英演示与测试均为合成内容，未包含生产数据库、截图、用户文件或会话。 |
| Worker、建表、构建、测试和派活说明 | 项目代码和示例配置。构建与测试只调用 Bash、Node.js 内置模块（包括 SQLite）；运行依赖浏览器和平台提供的 Worker、D1、身份及 MCP 服务。无随包分发的运行时、SDK、第三方 npm 依赖或托管模板资源。平台名称和接口用于兼容说明，相关服务另受平台条款约束。 |
| 许可文本 | [PolyForm 官方原文](https://polyformproject.org/licenses/noncommercial/1.0.0.txt)，未改正文。条文中的示例公司不是本项目署名。 |

这是内容盘点，不是权属保证。项目许可仅可覆盖许可方有权许可的部分。引入第三方素材前逐项检查修改、再分发及署名要求；第三方保留各自权利。公开仓库不应提交站点清单、连接文件、测试数据以外的报告、个人信息或历史仓库。即使以后删除公开文件，其他人的克隆与分叉也可能保留副本。

## English

The project was built with AI assistance. A pixel office is the visual concept. No code, tile set, map, sprite sheet or font was imported from a reference project. No reference project's license is being used to cover unrelated assets.

| Item | Source and distribution boundary |
| --- | --- |
| Floorboards, light and rug | The `furniture` routine in `app/app/office.js` draws staggered rectangles and seeded grain directly on Canvas. No external tile assets. |
| Skyline, windows, stars, clouds, sign | `skyline` and project-specific bitmap patterns for five letters. No font file. |
| Robots, stations, speech bubbles, screens, shelves, aquarium, plants, cat, couch and wall decorations | Drawing routines, palettes, pixel rows and primitive shapes in the same file. No images, sound clips, models or third-party sprites. |
| Header mark, avatars, navigation, tools and cards | Inline SVG geometry in `index.html` and `main.js`, with project CSS in `main.css`. No icon pack or platform logo. |
| Body and monospace text | CSS selects locally available faces such as Inter, Segoe UI, PingFang SC, Microsoft YaHei, Noto Sans CJK SC and Consolas, with generic fallbacks. No fonts are fetched, embedded, redistributed or relicensed. |
| Reports, translations and examples | Written for this project. Test and demo content is synthetic; no production database, screenshots, user files or conversations. |
| Worker, schema, build, tests and reporting instructions | Project code and example configuration. Build and tests use Bash and Node.js built-ins including SQLite. The browser and platform provide the runtime, Worker, D1, identity and MCP services. No runtime, SDK, external npm dependencies or hosting template assets are bundled. Platform names describe compatibility; separate service terms apply. |
| License text | [Unmodified PolyForm text](https://polyformproject.org/licenses/noncommercial/1.0.0.txt). The example company in the license is not an attribution for this project. |

This inventory is not a guarantee of ownership. Project licensing can cover only material the licensor can license. Check modification, redistribution and credit requirements separately before adding third-party assets. Do not publish real hosting manifests, bindings, reports, personal details or repository history. Deleting a public file later cannot reliably remove copies in forks or clones.

## 插件工作方法 · Plugin workflows

v2.3.0 参考 Lauren Tan 的 [pstack](https://github.com/cursor/plugins/tree/main/pstack) 工作方法。各技能保留相应参考链接。公开包仅含 Dot HQ 的适配说明、辅助脚本、无绑定清单和许可说明。脚本使用 Python 标准库。实际站点绑定、用户偏好和任务记录不随包分发。

The Dot HQ adaptations draw on [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan. Individual skills link to relevant references. The distribution contains the adapted workflows, standard-library Python helpers, unbound manifests and notices. It excludes live Site bindings, user preferences and task records.
