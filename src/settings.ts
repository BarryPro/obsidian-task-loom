import { App, PluginSettingTab } from 'obsidian';
import type { SettingDefinitionItem } from 'obsidian';
import { t } from './i18n.ts';
import type TaskLoomPlugin from './main.ts';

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
              '恢复默认目录、排除列表与扫描模式。不会修改任何项目笔记。',
              'Restore the default folder, exclusions, and scope. Project notes are untouched.',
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
      default:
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
    }
  }
}
