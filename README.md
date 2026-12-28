# Task Loom

**Task Loom** is an open-source Obsidian plugin for planning nested Markdown checkbox tasks as **Project → Requirement → Checklist**, with hierarchical list, board, calendar, and timeline views.

> **English**: Keep writing multiple `- [ ]` tasks in one Markdown file. Task Loom reads project notes, treats top-level checkboxes as requirements and indented checkboxes as checklists, and gives you board, calendar, and timeline planning views. Dates and completion are written back to the original Markdown line. MIT licensed. Install with BRAT using `BarryPro/obsidian-task-loom`.

## 为什么做这个插件

我喜欢 Notion 数据库式的任务规划：看板、日历、时间线都能用来排日程。但 Notion 的“一个任务一个文件”不符合我的笔记习惯，我也不想在 Obsidian 里为了任务管理再维护一套 frontmatter、标签或数据库字段。

Task Loom 的取舍很简单：

- **一个文件可以写很多条任务**，任务仍然是你熟悉的 Markdown 复选框。
- **项目 → 需求任务 → checklist** 用目录层级和缩进表达，不需要额外元数据。
- **查看和排期是只读汇总层**：你继续在原来的项目笔记里写任务，插件只在查看时把它们汇总成视图。
- **修改直接写回原行**：勾选、改日期、拖拽排期都只改对应的那一行，不重写整篇笔记。
- **本地运行**：不发起网络请求，不收集遥测，不上传任何笔记内容。

## 核心模型

| 你想要的层级 | 在 Obsidian 里的写法 |
|---|---|
| 项目 | `项目根目录/<项目>/` 文件夹；默认读取 `<项目>/<项目>.md`，没有同名文件时回退到 `index.md` |
| 需求任务 | 顶格的 `- [ ]`（也可以是 `*`、`+`、`1.`） |
| Checklist | 缩进在需求下面的 `- [ ]`，可继续嵌套 |
| 计划 / 截止日期 | 行尾写 `📅 2026-12-30`，或在日历/弹窗里选择日期 |
| 开始日期 | 行尾写 `⏳ 2026-12-29` 或 `🛫 2026-12-29`，时间线会画起止区间 |
| 已完成 | `- [x]` |

示例：

```markdown
## 当前行动

- [ ] 需求：落实首批结对和任务排期 📅 2026-12-30
  - [ ] 确认 8 个模块主R / backup 名单
  - [ ] 确认前端保障位
  - [ ] 在 Team 建首批排期

- [ ] 需求：完成近 3 个月真实回算 ⏳ 2026-12-29 📅 2027-01-09
  - [ ] 导出历史任务
  - [ ] 计算评分分布与 B4 占比
  - [ ] 输出复盘结论
```

说明：

- **不需要 `#需求` 标签**。顶格任务就是需求，缩进任务都是 checklist；此前为了 Tasklines 加的 `#需求` 会保留在原文里，但视图里会自动隐藏，不会影响使用。
- **不需要 frontmatter**，也不依赖 Bases、Dataview 或 Tasks 插件。
- 代码块（```` ``` ```` / `~~~`）里的复选框示例会被忽略。
- 直接子项和更深层 checklist 都会计入父需求的进度；当前版本不做父子自动联动，父项和子项可以分别勾选。
- 默认只读项目同名主页，避免把项目目录里的调研笔记、学习路线、模板步骤等复选框误当成需求。需要读取项目目录内其他笔记时，可在设置里切换为“项目目录内全部笔记”。

## 功能

### 1. 层级清单

- 按项目分组，显示需求所在章节、来源笔记、日期和 checklist 进度（如 `1/3`）。
- 支持展开 / 收起 checklist，保留多级缩进。
- 点击标题打开原笔记并跳到对应行；点击复选框直接写回 `[x]` / `[ ]`。
- 点击日期胶囊打开日期选择器：今天、明天、下周一、本周末、清除日期，或输入任意日期。
- 可用项目下拉框筛选单个项目，也可切换“显示已完成”查看已完成需求和进度。

### 2. 需求看板

- 七个列：**已逾期 / 今天 / 明天 / 本周 / 以后 / 未排期 / 已完成**。
- 把卡片拖到“今天 / 明天 / 本周 / 以后”会自动写入对应的 `📅` 日期；拖到“未排期”会清除日期并恢复为未完成；拖到“已完成”会勾选任务。
- 看板只展示需求层任务，checklist 留在层级清单里，避免把执行明细混进日程看板。
- 手机上可以用卡片或 chip 的 `⋯` 菜单选择“安排日期…”。

### 3. 日历

- 按月显示需求，支持上月 / 下月 / 回到本月。
- 左侧（窄屏时置顶）“未排期”托盘列出没有日期的需求。
- 把未排期需求拖到某一天即可排期；把已有需求拖到另一天即可改期。
- 点 `⋯` 或 `＋ 排期` 可在桌面和手机上打开日期弹窗。

### 4. 时间线

- 以周一为一周起点，显示 4 周窗口，可向前 / 向后切换周或回到本周。
- 只有 `📅` 的需求显示为单日标记；同时有 `⏳`/`🛫` 和 `📅` 的需求显示为起止区间条。
- 把底部“未排期需求”托盘中的任务拖到日期列即可设置日期；点击条或日期胶囊可修改日期。
- 时间线只展示需求层；checklist 作为需求详情留在层级清单中。

## 安装

### 要求

- Obsidian **1.13.0 或更高版本**（桌面端和移动端均支持；本项目在 Obsidian 1.16.2 上完成实跑验证）。

### 方式一：BRAT（推荐，跟随 GitHub Release）

1. 在 Obsidian 中安装并启用社区插件 **BRAT**。
2. 打开命令面板，执行 **BRAT: Add a beta plugin for testing**（不同 BRAT 版本文案可能略有差异）。
3. 输入仓库路径：

   ```text
   BarryPro/obsidian-task-loom
   ```

4. BRAT 会从 GitHub Release 下载 `main.js`、`manifest.json`、`styles.css` 并安装；安装后在“设置 → 第三方插件”中启用 **Task Loom**。
5. 后续发布新 Release 后，BRAT 可在启动时或手动检查更新。

> BRAT 需要仓库已经推送到 GitHub，并且存在带 `main.js`、`manifest.json`、`styles.css` 的 Release。本仓库的 `.github/workflows/release.yml` 会在推送版本 tag 时自动完成构建并发布 Release。

### 方式二：手动安装

从 GitHub Releases 下载以下三个文件：

- `main.js`
- `manifest.json`
- `styles.css`

放入 Vault 的 `.obsidian/plugins/task-loom/` 目录，然后重启 Obsidian，在“设置 → 第三方插件”中启用 **Task Loom**。

## 使用

1. 在项目根目录（默认 `1-Projects 项目`）下准备项目主页，例如：

   ```text
   1-Projects 项目/
   └── 示例项目/
       └── 示例项目.md
   ```

2. 在项目主页里写任务，顶格为需求，缩进为 checklist。
3. 点击左侧 Ribbon 的 Task Loom 图标，或打开命令面板执行 **Task Loom: Open project tasks view**。
4. 在顶部切换“层级清单 / 需求看板 / 日历 / 时间线”，用项目下拉框筛选项目，用“显示已完成”查看已完成项。
5. 排期：点击 `＋ 排期` / 日期胶囊，或在桌面端直接拖动需求卡片 / chip。

### 设置项

- **项目根目录**：默认 `1-Projects 项目`。每个一级子目录视为一个项目。
- **任务扫描范围**：
  - `项目同名主页（推荐）`：默认只读取 `<项目>/<项目>.md`（没有时读取 `index.md`），避免项目内调研笔记和模板污染需求列表。
  - `项目目录内全部笔记`：读取项目目录下全部 Markdown 文件；适合把每个需求写成独立笔记的用法。
- **排除目录**：每行一个 Vault 相对路径。默认排除模板目录和 `2-Areas 领域/260-Finance 财务`、`2-Areas 领域/280-Relationship 人脉`；插件同时强制跳过所有以 `.` 开头的隐藏目录。

## 隐私与写回安全

- 所有解析、筛选和写回都在本机 Obsidian 内完成，**没有网络请求、遥测或外部服务**。
- 只扫描配置的项目根目录，默认排除隐私目录、模板目录和隐藏目录。
- 修改走 Obsidian 的 `vault.process`，每次只改目标行：
  - 勾选只替换 `[ ]` / `[x]` 状态字符；
  - 日期只增删 `📅 YYYY-MM-DD`，保留 `#标签` 和行尾块引用 `^block-id`；
  - 保留原文件的换行风格（LF / CRLF）。
- 写回前会核对目标行原文；如果行已被移动或修改导致无法唯一匹配，会拒绝写入并提示刷新后重试，不会改错行。
- 建议用 Git 或 Obsidian Sync 保留笔记历史，重要改动前先提交一次。

## 参考的其他 Obsidian 插件做法

立项前核对了 Obsidian 官方示例插件、Tasklines、Obsidian Tasks 与 TaskForge 的仓库形态和发布方式：

| 做法 | 参考来源 | Task Loom 的采用方式 |
|---|---|---|
| 开源协议从首个提交就写进仓库根目录 | Obsidian Sample Plugin（0BSD）、Tasklines（MIT）、Obsidian Tasks（MIT） | 首个 commit 即包含 [LICENSE](LICENSE)（MIT），README 末尾也注明协议；不是后补 |
| `manifest.json` 与 `versions.json` 分离 | 官方示例插件 | 根目录提供 `manifest.json`（当前版本 `1.0.0`）和 `versions.json` 映射最低 Obsidian 版本 |
| 版本 tag 必须与 `manifest.json` 完全一致，不带 `v` 前缀 | 官方示例插件、Tasklines 发布流程 | `.npmrc` 设置 `tag-version-prefix=""`；发布工作流校验 `tag == manifest.version == package.version` |
| Release 附件放置 `main.js`、`manifest.json`、`styles.css` | 官方示例插件 README、Tasklines 发布流程 | 发布工作流自动构建并上传这三个文件；这也是 BRAT 能直接安装的前提 |
| 用 GitHub Actions 自动构建、测试、lint 后创建 Release | 官方示例插件、Tasklines | `.github/workflows/release.yml` 在 tag push 时执行构建、单测、lint、创建 Release，并附带可手动安装的 zip |
| 闭源插件不复制、不改写 | TaskForge 1.0.5 | 本项目为从零编写的原创实现，不复制 Tasklines 或其他插件的源码、文案、图标与素材 |
| 上架社区目录前保持独立命名与原创代码 | Obsidian 开发者政策 | 插件名不含 “Obsidian”，ID 为 `task-loom`，后续满足 README/LICENSE/Release 后可直接申请上架 |

## 开发

需要 Node.js 20 或更高版本（本项目使用 Node 24 开发和测试）。

```bash
npm ci
npm run dev      # 开发构建并监听
npm run build    # tsc 类型检查 + esbuild 生产构建
npm test         # Node 原生测试运行器，15 个纯逻辑测试
npm run lint     # eslint-plugin-obsidianmd 推荐规则
```

目录结构：

```text
obsidian-task-loom/
├── src/
│   ├── main.ts          # 插件入口、命令、设置、写回
│   ├── view.ts          # 自定义 ItemView 与工具栏
│   ├── parser.ts        # Markdown 复选框 / 层级 / 日期解析
│   ├── writeback.ts     # 单行安全写回
│   ├── dates.ts         # 本地日期、周/月、看板分桶
│   ├── store.ts         # Vault 文件扫描与增量刷新
│   ├── paths.ts         # 路径规范化与隐私排除
│   ├── settings.ts      # Obsidian 1.13+ 声明式设置
│   ├── date-modal.ts    # 日期选择弹窗
│   └── views/           # 层级清单、看板、日历、时间线
├── tests/               # 解析、写回、日期、路径单测
├── manifest.json
├── versions.json
├── styles.css
├── LICENSE
└── .github/workflows/   # CI 与 Release
```

发布新版本：

```bash
npm version patch        # 更新 package.json、manifest.json、versions.json，并创建同名 tag
git push
git push --tags
```

推送 tag 后，GitHub Actions 会校验版本、运行 `npm run build && npm test && npm run lint`，然后创建 GitHub Release 并附加 `main.js`、`manifest.json`、`styles.css` 和 `release/task-loom-<version>.zip`。发布完成后即可在 BRAT 中更新。

## 已知边界

- 只处理列表形式的复选框（`- [ ]`、`* [ ]`、`+ [ ]`、`1. [ ]`）；引用块里的 `> - [ ]` 和表格里的复选框不会进入视图。
- 日历只到“哪一天”，不做小时/分钟时段、提醒或重复任务。
- 父需求与 checklist 之间不做自动勾选联动；进度会实时统计。
- 首次上架前还没有社区目录审核记录；当前按官方插件指南和示例插件规范准备。

## License

[MIT](LICENSE) © 2026 BarryPro

本项目为原创实现；功能思路参考了 Obsidian 社区任务插件，但未复制任何第三方插件源码。第三方名称仅用于说明兼容性和生态做法，不代表原作者背书。
