import { App, PluginSettingTab } from 'obsidian';
import type { SettingDefinitionItem } from 'obsidian';
import {
  BOARD_BUCKETS,
  boardBucketRuleDescription,
  defaultBoardBucketLabel,
  isBoardBucket,
  normalizeBoardLabel,
} from './board.ts';
import { getCoreDailyNotesConfig } from './daily-config.ts';
import { normalizeDailyNotesRange } from './daily.ts';
import { normalizeThisWeekMode } from './dates.ts';
import { isChinese, t } from './i18n.ts';
import { normalizeOpenFileMode } from './open-mode.ts';
import { normalizeQuadrantMaxItems, normalizeQuadrantUrgentDays } from './quadrant.ts';
import {
  parseDayPlanActiveEnd,
  parseDayPlanActiveStart,
  normalizeDayPlanDefaultMinutes,
  normalizeDayPlanActiveRange,
  timeToMinutes,
} from './time.ts';
import type TaskLoomPlugin from './main.ts';

const BOARD_LABEL_KEY_PREFIX = 'boardLabel:';

export class TaskLoomSettingTab extends PluginSettingTab {
  private readonly plugin: TaskLoomPlugin;

  constructor(app: App, plugin: TaskLoomPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        type: 'group',
        heading: t('项目范围', 'Project scope'),
        items: [
          {
            name: t('项目根目录', 'Projects folder'),
            desc: t(
              '每个一级子目录视为一个项目，默认读取项目同名主页（如 1-Projects 项目/示例项目/示例项目.md）。',
              'Each first-level folder is a project. By default, the plugin reads the same-named project note inside it.',
            ),
            control: {
              type: 'text',
              key: 'projectsFolder',
              placeholder: '1-Projects 项目',
            },
          },
          {
            name: t('任务扫描范围', 'Task scope'),
            desc: t(
              '默认只读项目同名主页，避免把项目里的调研笔记、模板和学习清单误当成需求。',
              'The default reads only the same-named project note, avoiding research notes, templates, and reading lists.',
            ),
            control: {
              type: 'dropdown',
              key: 'scanMode',
              options: {
                'project-home': t('项目同名主页（推荐）', 'Project home note only (recommended)'),
                'all-notes': t('项目目录内全部笔记', 'All notes in project folders'),
              },
            },
          },
          {
            name: t('排除目录', 'Excluded folders'),
            desc: t(
              '每行一个 Vault 相对路径。即使扫描范围设错，也会跳过这些目录以及所有隐藏目录。',
              'One Vault-relative path per line. These folders and all hidden folders are skipped even if the scope is wider.',
            ),
            control: {
              type: 'textarea',
              key: 'excludedFolders',
              rows: 5,
              placeholder: '5-Template 模板\n2-Areas 领域/260-Finance 财务\n2-Areas 领域/280-Relationship 人脉',
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('日报与 Thino', 'Daily notes & Thino'),
        items: [
          {
            name: t('读取日报与 Thino', 'Read daily notes & Thino'),
            desc: t(
              '把日报里手写的 - [ ] 和 Thino 备忘录（- HH:mm）下的复选框汇总进 Task Loom；自动汇总区块（GitHub / 论文 / 芯片 / 英语 / 资讯 / Agent 交付 / MyFlicker 会话任务）始终跳过。',
              'Include hand-written - [ ] checkboxes and checkboxes nested under Thino memos (- HH:mm) from daily notes. Auto-generated digest blocks are always skipped.',
            ),
            control: {
              type: 'toggle',
              key: 'dailyNotesEnabled',
              defaultValue: true,
            },
          },
          {
            name: t('日报目录', 'Daily notes folder'),
            desc: t(
              `留空跟随 Obsidian 核心「日记」设置的目录（当前：${getCoreDailyNotesConfig(this.app).folder || 'Vault 根目录'}）。`,
              `Leave empty to follow Obsidian's core Daily notes folder (current: ${getCoreDailyNotesConfig(this.app).folder || 'vault root'}).`,
            ),
            control: {
              type: 'text',
              key: 'dailyNotesFolder',
              placeholder: getCoreDailyNotesConfig(this.app).folder || 'YYYY-MM-DD.md',
            },
          },
          {
            name: t('读取范围', 'Date range'),
            desc: t(
              '只读取最近这些天的日报，避免把很久以前的 Thino 备忘录一次性带进待办；需要时可切到「全部」。',
              'Only read daily notes from this window so old Thino memos do not flood the task list. Switch to All when needed.',
            ),
            control: {
              type: 'dropdown',
              key: 'dailyNotesRange',
              options: {
                'recent-7': t('最近 7 天', 'Last 7 days'),
                'recent-14': t('最近 14 天', 'Last 14 days'),
                'recent-30': t('最近 30 天（默认）', 'Last 30 days (default)'),
                'recent-90': t('最近 90 天', 'Last 90 days'),
                all: t('全部日报', 'All daily notes'),
              },
            },
          },
          {
            name: t('读取 Thino 备忘录中的复选框', 'Read checkboxes inside Thino memos'),
            desc: t(
              '识别日报里 - HH:mm 开头的 Thino 备忘录，把其缩进下的 - [ ] 当作任务，并保留时间与备忘录原文作为上下文。',
              'Treat indented - [ ] checkboxes below a - HH:mm Thino memo as tasks, keeping the memo time and text as context.',
            ),
            control: {
              type: 'toggle',
              key: 'dailyNotesThino',
              defaultValue: true,
            },
          },
          {
            name: t('读取日报 #Todo 与手写复选框', 'Read daily #Todo and hand-written checkboxes'),
            desc: t(
              '读取日报里除自动汇总区块外的普通 - [ ]；Logseq & #Todo 分组会标为 #Todo，其余按所在章节归组。',
              'Read ordinary - [ ] checkboxes outside generated digest blocks. The Logseq & #Todo section is tagged as #Todo; other tasks keep their headings.',
            ),
            control: {
              type: 'toggle',
              key: 'dailyNotesLogseq',
              defaultValue: true,
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('日计划（侧边栏）', 'Day plan (sidebar)'),
        items: [
          {
            name: t('每日活跃时间 · 开始', 'Daily active hours · start'),
            desc: t(
              '时间轴默认从这个时间开始显示，格式 HH:MM，默认 08:00。',
              'The day plan starts at this time by default. Use HH:MM; the default is 08:00.',
            ),
            control: {
              type: 'text',
              key: 'dayPlanActiveStart',
              placeholder: '08:00',
              validate: (value) => {
                const start = parseDayPlanActiveStart(value);
                if (start === null) {
                  return t(
                    '请输入 HH:MM 格式的时间，例如 08:00。',
                    'Enter a time in HH:MM format, such as 08:00.',
                  );
                }
                const end = this.plugin.settings.dayPlanActiveEnd;
                if ((timeToMinutes(start) ?? 0) >= (timeToMinutes(end) ?? 1440)) {
                  return t(
                    `开始时间必须早于结束时间（当前结束 ${end}）。`,
                    `Start must be earlier than the end time (currently ${end}).`,
                  );
                }
                return;
              },
            },
          },
          {
            name: t('每日活跃时间 · 结束', 'Daily active hours · end'),
            desc: t(
              '时间轴默认显示到这个时间，格式 HH:MM，默认 24:00；填 00:00 也按午夜 24:00 处理。有任务早于开始时间或晚于结束时间时，时间轴会自动扩展，不会隐藏任务。',
              'The day plan ends at this time by default. Use HH:MM; the default is 24:00, and 00:00 also means midnight. Tasks earlier or later than the active hours expand the timeline automatically.',
            ),
            control: {
              type: 'text',
              key: 'dayPlanActiveEnd',
              placeholder: '24:00',
              validate: (value) => {
                const end = parseDayPlanActiveEnd(value);
                if (end === null) {
                  return t(
                    '请输入 HH:MM 格式的时间，例如 24:00。',
                    'Enter a time in HH:MM format, such as 24:00.',
                  );
                }
                const start = this.plugin.settings.dayPlanActiveStart;
                if ((timeToMinutes(end) ?? 1440) <= (timeToMinutes(start) ?? 480)) {
                  return t(
                    `结束时间必须晚于开始时间（当前开始 ${start}）。`,
                    `End must be later than the start time (currently ${start}).`,
                  );
                }
                return;
              },
            },
          },
          {
            name: t('默认任务时长', 'Default task duration'),
            desc: t(
              '只写了开始时间（如 09:00）的任务，以及拖入时间轴、点击时段新建的任务，都按这个时长显示结束时间。',
              'Tasks with only a start time (such as 09:00), tasks dropped on the timeline, and new tasks created from a time slot use this duration.',
            ),
            control: {
              type: 'dropdown',
              key: 'dayPlanDefaultMinutes',
              options: {
                '15': t('15 分钟', '15 minutes'),
                '30': t('30 分钟（默认）', '30 minutes (default)'),
                '45': t('45 分钟', '45 minutes'),
                '60': t('1 小时', '1 hour'),
                '90': t('1.5 小时', '1.5 hours'),
                '120': t('2 小时', '2 hours'),
              },
            },
          },
          {
            name: t('日计划时间写法', 'Day plan time syntax'),
            desc: t(
              '在任务文字开头写 HH:MM 或 HH:MM–HH:MM（支持 -、–、—、~），即可显示在一天的小时时间轴上；点击或拖选空白时段可按默认时长新建日报任务。',
              'Start a task text with HH:MM or HH:MM–HH:MM (supports -, –, —, ~) to place it on the hourly timeline. Click or drag an empty slot to create a task in that day’s daily note.',
            ),
            render: (setting) => {
              setting.setClass('pl-setting-help');
              setting.descEl.createEl('pre', {
                cls: 'pl-syntax-example',
                text: [
                  '### Logseq & #Todo',
                  '- [ ] 09:00–10:00 需求评审',
                  '- [ ] 14:30 写周报',
                ].join('\n'),
              });
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('日历', 'Calendar'),
        items: [
          {
            name: t('日历中隐藏已完成任务', 'Hide completed tasks in calendar'),
            desc: t(
              '默认关闭：日历会继续显示已完成任务，方便回看一个月完成了什么。开启后月、半月、周、多日和单日视图都会隐藏已完成任务。也可以直接点日历顶部的「显示已完成」开关切换，两处状态保持一致。',
              'Off by default: the calendar keeps showing completed tasks so you can review what got done. When on, completed tasks are hidden in month, half-month, week, multi-day and day views. The “Show completed” switch in the calendar toolbar changes the same option.',
            ),
            control: {
              type: 'toggle',
              key: 'calendarHideCompleted',
              defaultValue: false,
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('四象限与回顾', 'Quadrant & review'),
        items: [
          {
            name: t('紧急判定窗口', 'Urgent window'),
            desc: t(
              '逾期或在这个天数内到期的需求自动归为「紧急」。没有日期的任务默认不紧急；需求默认算「重要」。拖拽卡片或使用任务菜单分类时，会把 ⏫/🔽 与 🔥/🧊 标记写回原行。',
              'Requirements that are overdue or due within this many days count as urgent. Undated tasks are not urgent by default; requirements are important by default. Dragging cards or using the task menu writes ⏫/🔽 and 🔥/🧊 markers back to the original line.',
            ),
            control: {
              type: 'dropdown',
              key: 'quadrantUrgentDays',
              options: {
                '3': t('3 天内（含今天）', 'Within 3 days'),
                '7': t('7 天内（默认）', 'Within 7 days (default)'),
                '14': t('14 天内', 'Within 14 days'),
              },
            },
          },
          {
            name: t('每象限最多展示', 'Max items per quadrant'),
            desc: t(
              '每个象限最多直接展示这些任务，超出部分折叠为「展开其余 N 条」，展开后只在该象限内滚动，避免一个象限把其他象限挤出屏幕。',
              'Show at most this many tasks per quadrant. The rest collapse behind “Show N more” and scroll inside that quadrant when expanded, so one quadrant never pushes the others off screen.',
            ),
            control: {
              type: 'dropdown',
              key: 'quadrantMaxItems',
              options: {
                '5': t('5 条', '5 items'),
                '8': t('8 条（默认）', '8 items (default)'),
                '10': t('10 条', '10 items'),
                '15': t('15 条', '15 items'),
                '0': t('不限制', 'No limit'),
              },
            },
          },
          {
            name: t('四象限标记写法', 'Quadrant marker syntax'),
            desc: t(
              '在任务行写 ⏫ 表示重要、🔽 表示不重要，🔥 表示紧急、🧊 表示不紧急；这些标记会自动隐藏，不会出现在任务标题里。删除这些标记即恢复按日期自动判断。',
              'Add ⏫ for important, 🔽 for not important, 🔥 for urgent, and 🧊 for not urgent. The markers stay out of task titles; remove them to fall back to date-based urgency.',
            ),
            render: (setting) => {
              setting.setClass('pl-setting-help');
              setting.descEl.createEl('pre', {
                cls: 'pl-syntax-example',
                text: [
                  '- [ ] 紧急且重要 🔥 📅 2026-12-31',
                  '- [ ] 重要但不急 ⏫ 🧊',
                  '- [ ] 低优先且紧急 🔽 🔥',
                ].join('\n'),
              });
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('打开笔记', 'Opening notes'),
        items: [
          {
            name: t('点击任务或项目时', 'When clicking a task or project'),
            desc: t(
              '默认在 Task Loom 内从右侧滑出抽屉预览原笔记（手机上占满宽度），不离开当前视图；按住 Cmd/Ctrl 点击仍在主区域新标签页打开。',
              'By default the source note slides open in a preview drawer inside Task Loom (full width on mobile) without leaving the view. Cmd/Ctrl-click still opens a new main-area tab.',
            ),
            control: {
              type: 'dropdown',
              key: 'openMode',
              options: {
                drawer: t('抽屉预览（默认）', 'Preview drawer (default)'),
                tab: t('新标签页打开', 'Open in a new tab'),
              },
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('触屏交互', 'Touch interaction'),
        items: [
          {
            name: t('长按拖拽移动任务', 'Long-press drag to move tasks'),
            desc: t(
              '手机上长按任务约 0.4 秒后拖动：拖到日历或时间线的日期可改期，拖到看板状态列可移动分桶；未移动就松手不会修改任务。关闭后仍可用卡片菜单或日历图标安排。',
              'On touch screens, press and hold a task for about 0.4 seconds, then drag it to a calendar or timeline day, or to a board column. Releasing without moving leaves the task unchanged. When off, use the card menu or calendar icon instead.',
            ),
            control: {
              type: 'toggle',
              key: 'touchDrag',
              defaultValue: true,
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('需求看板', 'Requirement board'),
        items: [
          {
            name: t('本周与以后的分界', 'This week and later boundary'),
            desc: t(
              '默认按自然周（周一至周日）划分；“未来 N 天”从今天算起并包含今天。修改后会同步影响看板分列、列标题日期和拖拽落点，不改变 📅 日期。',
              'The default follows a Monday-to-Sunday calendar week. Future-day options include today. This changes board grouping, date hints, and drop targets without editing 📅 dates.',
            ),
            control: {
              type: 'dropdown',
              key: 'thisWeekMode',
              options: {
                'calendar-week': t('自然周（默认）', 'Calendar week (default)'),
                'next-7': t('未来 7 天（含今天）', 'Next 7 days (including today)'),
                'next-14': t('未来 14 天（含今天）', 'Next 14 days (including today)'),
                'next-30': t('未来 30 天（含今天）', 'Next 30 days (including today)'),
              },
            },
          },
          ...BOARD_BUCKETS.map((bucket) => {
            const zhLabel = defaultBoardBucketLabel(bucket, true);
            const enLabel = defaultBoardBucketLabel(bucket, false);
            const currentDefault = defaultBoardBucketLabel(bucket, isChinese());
            return {
              name: t(`「${zhLabel}」列名称`, `"${enLabel}" column label`),
              desc: t(
                `默认：${zhLabel}。${boardBucketRuleDescription(bucket, true)} 留空恢复默认，最多 24 个字符。`,
                `Default: ${enLabel}. ${boardBucketRuleDescription(bucket, false)} Leave empty to restore the default (max 24 characters).`,
              ),
              control: {
                type: 'text' as const,
                key: `${BOARD_LABEL_KEY_PREFIX}${bucket}`,
                placeholder: currentDefault,
              },
            };
          }),
        ],
      },
      {
        type: 'group',
        heading: t('Markdown 写法', 'Markdown syntax'),
        items: [
          {
            name: t('语法与写回规则', 'Syntax and writeback'),
            desc: t(
              '顶格的 - [ ] 是需求任务；缩进 2 个空格的 - [ ] 是 checklist。不需要额外标签或 frontmatter。',
              'A top-level - [ ] is a requirement; an indented - [ ] is a checklist item. No extra tag or frontmatter is required.',
            ),
            render: (setting) => {
              setting.setClass('pl-setting-help');
              setting.descEl.createEl('pre', {
                cls: 'pl-syntax-example',
                text: [
                  '## 当前需求',
                  '',
                  '- [ ] 需求：完成首批排期 📅 2026-12-30',
                  '  - [ ] 确认 8 个模块主R / backup 名单',
                  '  - [ ] 在 Team 建首批排期',
                  '',
                  '- [ ] 需求：三个月真实回算 ⏳ 2026-12-29 📅 2027-01-09',
                  '  - [ ] 导出历史任务',
                  '  - [ ] 输出复盘结论',
                ].join('\n'),
              });
              setting.descEl.createEl('p', {
                text: t(
                  '📅 表示计划/截止日期；⏳ 或 🛫 表示开始日期，时间线会据起止日期画区间。',
                  '📅 is the planned/due date. ⏳ or 🛫 is the start date used for timeline ranges.',
                ),
              });
              setting.descEl.createEl('p', {
                cls: 'pl-settings-privacy',
                text: t(
                  '所有解析与写回都在本机完成，插件不发起网络请求，也不会改动未涉及的行。',
                  'Everything runs locally. The plugin makes no network requests and leaves unrelated lines untouched.',
                ),
              });
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('恢复默认', 'Reset'),
        items: [
          {
            name: t('恢复默认设置', 'Restore defaults'),
            desc: t(
              '恢复默认目录、排除列表、扫描模式、日报与 Thino、日历显示、每日活跃时间、四象限判定与展示上限、触屏交互、本周分界与看板列名。不会修改任何笔记。',
              'Restore the default folders, exclusions, scope, daily/Thino options, calendar visibility, daily active hours, quadrant window and display limit, touch interaction, week boundary, and board labels. Notes are untouched.',
            ),
            render: (setting) => {
              setting.addButton((button) => {
                button
                  .setButtonText(t('恢复默认', 'Restore defaults'))
                  .onClick(async () => {
                    await this.plugin.resetSettings();
                    this.update();
                  });
              });
            },
          },
        ],
      },
    ];
  }

  getControlValue(key: string): unknown {
    switch (key) {
      case 'projectsFolder':
        return this.plugin.settings.projectsFolder;
      case 'scanMode':
        return this.plugin.settings.scanMode;
      case 'excludedFolders':
        return this.plugin.settings.excludedFolders.join('\n');
      case 'thisWeekMode':
        return this.plugin.settings.thisWeekMode;
      case 'openMode':
        return this.plugin.settings.openMode;
      case 'touchDrag':
        return this.plugin.settings.touchDrag;
      case 'dailyNotesEnabled':
        return this.plugin.settings.dailyNotesEnabled;
      case 'dailyNotesFolder':
        return this.plugin.settings.dailyNotesFolder;
      case 'dailyNotesRange':
        return this.plugin.settings.dailyNotesRange;
      case 'dailyNotesThino':
        return this.plugin.settings.dailyNotesThino;
      case 'dailyNotesLogseq':
        return this.plugin.settings.dailyNotesLogseq;
      case 'calendarHideCompleted':
        return this.plugin.settings.calendarHideCompleted;
      case 'dayPlanActiveStart':
        return this.plugin.settings.dayPlanActiveStart;
      case 'dayPlanActiveEnd':
        return this.plugin.settings.dayPlanActiveEnd;
      case 'dayPlanDefaultMinutes':
        return String(this.plugin.settings.dayPlanDefaultMinutes);
      case 'quadrantUrgentDays':
        return String(this.plugin.settings.quadrantUrgentDays);
      case 'quadrantMaxItems':
        return String(this.plugin.settings.quadrantMaxItems);
      default:
        if (key.startsWith(BOARD_LABEL_KEY_PREFIX)) {
          const bucket = key.slice(BOARD_LABEL_KEY_PREFIX.length);
          return isBoardBucket(bucket) ? this.plugin.settings.boardLabels[bucket] ?? '' : '';
        }
        return undefined;
    }
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    switch (key) {
      case 'projectsFolder':
        await this.plugin.updateSettings({
          projectsFolder: typeof value === 'string' ? value : '',
        });
        break;
      case 'scanMode':
        await this.plugin.updateSettings({
          scanMode: value === 'all-notes' ? 'all-notes' : 'project-home',
        });
        break;
      case 'excludedFolders':
        await this.plugin.updateSettings({
          excludedFolders: (typeof value === 'string' ? value : '')
            .split(/\r?\n/)
            .map((item) => item.trim())
            .filter((item) => item.length > 0),
        });
        break;
      case 'thisWeekMode':
        await this.plugin.updateSettings({
          thisWeekMode: normalizeThisWeekMode(value),
        });
        break;
      case 'openMode':
        await this.plugin.updateSettings({
          openMode: normalizeOpenFileMode(value),
        });
        break;
      case 'touchDrag':
        await this.plugin.updateSettings({
          touchDrag: value !== false,
        });
        break;
      case 'dailyNotesEnabled':
        await this.plugin.updateSettings({
          dailyNotesEnabled: value !== false,
        });
        break;
      case 'dailyNotesFolder':
        await this.plugin.updateSettings({
          dailyNotesFolder: typeof value === 'string' ? value.trim() : '',
        });
        break;
      case 'dailyNotesRange':
        await this.plugin.updateSettings({
          dailyNotesRange: normalizeDailyNotesRange(value),
        });
        break;
      case 'dailyNotesThino':
        await this.plugin.updateSettings({
          dailyNotesThino: value !== false,
        });
        break;
      case 'dailyNotesLogseq':
        await this.plugin.updateSettings({
          dailyNotesLogseq: value !== false,
        });
        break;
      case 'calendarHideCompleted':
        await this.plugin.updateSettings({
          calendarHideCompleted: value === true,
        });
        break;
      case 'dayPlanActiveStart': {
        const range = normalizeDayPlanActiveRange(
          value,
          this.plugin.settings.dayPlanActiveEnd,
          {
            start: this.plugin.settings.dayPlanActiveStart,
            end: this.plugin.settings.dayPlanActiveEnd,
          },
        );
        await this.plugin.updateSettings({
          dayPlanActiveStart: range.start,
          dayPlanActiveEnd: range.end,
        });
        break;
      }
      case 'dayPlanActiveEnd': {
        const range = normalizeDayPlanActiveRange(
          this.plugin.settings.dayPlanActiveStart,
          value,
          {
            start: this.plugin.settings.dayPlanActiveStart,
            end: this.plugin.settings.dayPlanActiveEnd,
          },
        );
        await this.plugin.updateSettings({
          dayPlanActiveStart: range.start,
          dayPlanActiveEnd: range.end,
        });
        break;
      }
      case 'dayPlanDefaultMinutes':
        await this.plugin.updateSettings({
          dayPlanDefaultMinutes: normalizeDayPlanDefaultMinutes(value),
        });
        break;
      case 'quadrantUrgentDays':
        await this.plugin.updateSettings({
          quadrantUrgentDays: normalizeQuadrantUrgentDays(value),
        });
        break;
      case 'quadrantMaxItems':
        await this.plugin.updateSettings({
          quadrantMaxItems: normalizeQuadrantMaxItems(value),
        });
        break;
      default:
        if (key.startsWith(BOARD_LABEL_KEY_PREFIX)) {
          const bucket = key.slice(BOARD_LABEL_KEY_PREFIX.length);
          if (!isBoardBucket(bucket)) break;
          const boardLabels = { ...this.plugin.settings.boardLabels };
          const label = typeof value === 'string' ? normalizeBoardLabel(value) : '';
          if (label) boardLabels[bucket] = label;
          else delete boardLabels[bucket];
          await this.plugin.updateSettings({ boardLabels });
        }
        break;
    }
  }
}
