# Task Loom

**Task Loom** is an open-source Obsidian plugin for planning nested Markdown checkbox tasks as **Project → Requirement → Checklist**, with hierarchical list, board, calendar, and timeline views.

> **English**: Keep writing multiple `- [ ]` tasks in one Markdown file. Task Loom reads project notes, treats top-level checkboxes as requirements and indented checkboxes as checklists, and gives you board, calendar, and timeline planning views. Dates and completion are written back to the original Markdown line. The layout adapts to phone, foldable, split-screen, and narrow desktop panes. MIT licensed. Install with BRAT using `BarryPro/obsidian-task-loom`.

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

- 按原文结构渲染为树：**项目 → 章节分组（如「主线 A」）→ 需求 → checklist**，可逐级展开 / 收起；没有章节标题的任务直接挂在项目下。
- 每个需求显示当前状态、来源笔记（读其他笔记时）、日期和全部子项进度（如 `1/3`）；checklist 可继续向下嵌套任意层级，每层都有自己的折叠按钮和缩进引导线。
- 点击标题打开原笔记并跳到对应行；点击复选框直接写回 `[x]` / `[ ]`。
- 点击日期胶囊打开日期选择器：今天、明天、下周一、本周末、清除日期，或输入任意日期。
- 可用顶部项目菜单筛选单个项目，也可切换“显示已完成”查看已完成需求和进度。

### 2. 需求看板

- 七个列：**已逾期 / 今天 / 明天 / 本周 / 以后 / 未排期 / 已完成**。
- 把卡片拖到“今天 / 明天 / 本周 / 以后”会自动写入对应的 `📅` 日期；拖到“未排期”会清除日期并恢复为未完成；拖到“已完成”会勾选任务。
- 看板只展示需求层任务，checklist 留在层级清单里，避免把执行明细混进日程看板。
- 面板宽度 ≤ 860px（手机、折叠屏竖屏）时，看板改为**按状态纵向分组**的列表：顶部固定状态跳转条（今天 / 明天 / 本周 / 已逾期 / 以后 / 未排期 / 已完成），点一下跳到对应分组；空分组只保留标题行，不占整屏；折叠屏竖屏空间足够时卡片自动排成两列。
- 更宽的折叠屏横向或桌面端保留横向列看板（246–300px 列宽），可横向滚动并用状态跳转条定位。
- 触摸端不依赖拖拽：卡片 `⋯` 菜单提供“移到今天 / 明天 / 本周 / 以后 / 未排期”和“安排日期…”，可直接写回原行。

### 3. 日历

- 按月显示需求，支持上月 / 下月 / 回到本月。
- 恢复上次月份时，如果保存的是过去的空月份（没有任何排期），会自动回到本月。
- 左侧（窄屏时置顶）“未排期”侧栏按项目分组列出没有日期的需求，可随时收起或展开。
- 每行右侧的日历图标始终可见：点它可为这条需求选择日期；把未排期需求拖到某一天也可排期，把已有需求拖到另一天即可改期。
- 选中某一天后，点工具栏或空状态里的「安排到 MM-DD」，可以搜索并多选未排期需求，一次安排到这一天。
- 所选日期没有排期时，日历会显示一条空状态提示（本月还没有排期 / 某日暂无排期），并给出直接的「安排到 MM-DD」按钮，不会只剩一张空网格。
- 日历主区域较窄时（例如手机、折叠屏展开态或带侧栏的桌面）自动切换为“月历点阵 + 选中日议程”：点击日期即可在下方查看并勾选当天的需求，不再把复选框硬塞进日期格，也不产生横向滚动。
- 面板较矮时会自动滚动到包含今天的那一周，避免“今天”落在首屏之外；选中日议程仍保留在底部。

### 4. 时间线

- 以周一为一周起点，时间窗口随面板宽度自适应：窄屏 1 周、折叠屏/中等宽度 2 周、宽屏 4 周；可向前 / 向后切换周或回到本周。
- 宽屏采用“左侧未排期侧栏 + 右侧日期网格”的两栏布局；≤940px 的竖屏面板改为“每条需求一行 + 日期条带”的卡片时间线，标题完整可读，日期格更宽。
- 横屏且高度较矮时自动切回紧凑表格，保证一屏能看到更多任务；即使当前窗口没有排期，也会显示完整日期网格和可拖放的日期列。
- 只有 `📅` 的需求显示为单日标记；同时有 `⏳`/`🛫` 和 `📅` 的需求显示为起止区间条，较长的区间会直接标出起止日期。
- 把未排期需求拖到日期列即可设置日期；点击区间条或单日标记可修改日期。触摸端点击需求行内的日期格即可改到该日，点击日历图标可打开日期弹窗。窗口外的已排期需求会在工具栏提示数量。
- 时间线只展示需求层；checklist 作为需求详情留在层级清单中。

### 5. 手机与折叠屏

- 所有布局都基于**容器宽度**（而不是窗口宽度）重排，适配单屏手机、折叠屏单屏 / 双屏 / 展开态、分屏窗口、横屏矮面板，以及 Obsidian 侧栏打开后的窄面板。
- 折叠或展开时只重新排版，不重置当前视图、项目筛选、选中日期、未排期侧栏开关等状态。
- 触摸设备使用更大的点击区域、常显的日期/更多按钮和 16px 日期输入框（避免 iOS 聚焦时自动放大），并适配底部安全区。
- 手机竖屏看板按状态纵向分组、空分组折叠为标题行；折叠屏竖屏卡片两列排列，横向保留列看板；状态跳转条固定在顶部并随滚动高亮当前分组。
- 层级清单、看板、checklist 与时间线标题可自然换行，不再被 Obsidian 全局 `button` 高度压成 30px 导致文字重叠或截断。
- 顶部工具栏在窄屏折为两行，折叠屏与手机宽度下均显示“显示已完成”文字；项目筛选与刷新按钮保持单行对齐。
- 手机 / 折叠屏竖屏的日历与时间线为「未排期 + 主视图」上下布局，未排期区默认能看到约两行；横屏矮面板或打开侧栏的窄分屏自动改为左右并排，日历不再被压成一条缝，并压缩月历行高与议程高度以露出更多周。
- 看板列、状态跳转条与日历议程列表支持触摸滚动；页面根容器与工具栏在 320px 宽度起均无横向溢出。

### 界面与交互参考

Task Loom 的界面借鉴了同类工具的信息架构，但代码、样式和文案均为原创实现：

- **Todoist / ClickUp 时间线与日历**：把“未排期”放在侧栏，与日期网格并排，拖入日期即可排期；时间线使用固定任务列 + 日期网格。
- **Linear**：低对比度分隔线、紧凑行高、轻量分段视图切换，让工具栏不抢内容。
- **Things 3**：复选框 → 标题 → 日期/进度的阅读顺序，checklist 缩进在需求下方；次级元数据保持弱化。
- **Obsidian 原生主题**：所有表面、边框和强调色都使用 Obsidian 主题变量，自动适配深浅色与自定义主题。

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
4. 在顶部切换“层级清单 / 需求看板 / 日历 / 时间线”，用项目菜单筛选项目，用“显示已完成”查看已完成项。
5. 排期：在日历里点某一天，再点「安排到 MM-DD」多选未排期需求；也可点未排期行右侧日历图标逐条排期，桌面端还能把需求拖到日期网格。手机端点击日期后在下方议程点「安排任务」；弹窗内可用搜索、多选和“今天 / 明天 / 下周一”等快捷日期。日历与时间线侧栏右上角可收起“未排期”。

### 设置项

- **项目根目录**：默认 `1-Projects 项目`。每个一级子目录视为一个项目。
- **任务扫描范围**：
  - `项目同名主页（推荐）`：默认只读取 `<项目>/<项目>.md`（没有时读取 `index.md`），避免项目内调研笔记和模板污染需求列表。
  - `项目目录内全部笔记`：读取项目目录下全部 Markdown 文件；适合把每个需求写成独立笔记的用法。
- **排除目录**：每行一个 Vault 相对路径。默认排除模板目录和 `2-Areas 领域/260-Finance 财务`、`2-Areas 领域/280-Relationship 人脉`；插件同时强制跳过所有以 `.` 开头的隐藏目录。
- **需求看板 · 本周与以后的分界**：默认按自然周（周一至周日）；也可选未来 7 / 14 / 30 天（从今天算起并包含今天）。修改后同步影响看板分列、列标题日期和拖拽 / 菜单落点，不会修改任务上的 `📅` 日期。
- **需求看板 · 列名称**：已逾期 / 今天 / 明天 / 本周 / 以后 / 未排期 / 已完成 七个列名都可自定义（最多 24 个字符），留空恢复默认；列名会同步用于看板列、状态跳转条和卡片菜单的移动项。
- **恢复默认**：一键恢复默认目录、排除列表、扫描模式、本周分界和全部列名，不会修改任何项目笔记。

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
| `manifest.json` 与 `versions.json` 分离 | 官方示例插件 | 根目录提供 `manifest.json`（当前版本 `1.1.0`）和 `versions.json` 映射最低 Obsidian 版本 |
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
npm test         # Node 原生测试运行器，26 个纯逻辑测试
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
- 触摸端不模拟 HTML5 拖拽，改用显式菜单、日期弹窗和日期格点击；看板列与状态跳转条仍可横向滑动。
- 手机与折叠屏适配通过容器宽度和触摸环境模拟验证（320–1018px 多尺寸），尚未在具体真机型号上做硬件实跑。
- 已提交到 Obsidian 社区目录（[task-loom](https://community.obsidian.md/plugins/task-loom)），正式审核状态以官方通知为准。

## License

[MIT](LICENSE) © 2026 BarryPro

本项目为原创实现；功能思路参考了 Obsidian 社区任务插件，但未复制任何第三方插件源码。第三方名称仅用于说明兼容性和生态做法，不代表原作者背书。
