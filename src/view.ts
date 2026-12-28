import { ItemView, Menu, setIcon, WorkspaceLeaf } from 'obsidian';
import type { ViewStateResult } from 'obsidian';
import { monthStart, todayIso } from './dates.ts';
import { DatePickerModal } from './date-modal.ts';
import { isChinese, t } from './i18n.ts';
import { isRequirement } from './parser.ts';
import type { GalleryState, ProjectInfo, TaskNode, ViewMode } from './types.ts';
import { renderBoardView } from './views/board-view.ts';
import { renderCalendarView } from './views/calendar-view.ts';
import {
  ALL_PROJECTS,
  createIconButton,
} from './views/context.ts';
import type { ViewActions, ViewRenderContext } from './views/context.ts';
import { renderListView } from './views/list-view.ts';
import { renderTimelineView } from './views/timeline-view.ts';
import type TaskLoomPlugin from './main.ts';

export const VIEW_TYPE_TASK_LOOM = 'task-loom-view';

const VIEW_MODES: { value: ViewMode; zh: string; en: string }[] = [
  { value: 'list', zh: '层级清单', en: 'Hierarchy' },
  { value: 'board', zh: '需求看板', en: 'Board' },
  { value: 'calendar', zh: '日历', en: 'Calendar' },
  { value: 'timeline', zh: '时间线', en: 'Timeline' },
];

export class TaskLoomView extends ItemView {
  private readonly plugin: TaskLoomPlugin;
  private viewMode: ViewMode = 'list';
  private projectFilter = ALL_PROJECTS;
  private showCompleted = false;
  private collapsedIds = new Set<string>();
  private calendarMonth = monthStart(todayIso());
  private timelineOffsetWeeks = 0;
  private renderTimer: number | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: TaskLoomPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_TASK_LOOM;
  }

  getDisplayText(): string {
    return 'Task Loom';
  }

  getIcon(): string {
    return 'list-checks';
  }

  async onOpen(): Promise<void> {
    this.contentEl.addClass('task-loom-view');
    this.plugin.views.add(this);
    await this.plugin.store.ensureLoaded();
    this.render();
  }

  async onClose(): Promise<void> {
    this.plugin.views.delete(this);
    if (this.renderTimer !== null) {
      window.clearTimeout(this.renderTimer);
      this.renderTimer = null;
    }
  }

  getState(): GalleryState & Record<string, unknown> {
    return {
      viewMode: this.viewMode,
      projectFilter: this.projectFilter,
      showCompleted: this.showCompleted,
      calendarMonth: this.calendarMonth,
      timelineOffsetWeeks: this.timelineOffsetWeeks,
      collapsedIds: [...this.collapsedIds],
    };
  }

  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    if (state && typeof state === 'object') {
      const saved = state as Partial<GalleryState>;
      if (saved.viewMode && VIEW_MODES.some((mode) => mode.value === saved.viewMode)) {
        this.viewMode = saved.viewMode;
      }
      if (typeof saved.projectFilter === 'string') {
        this.projectFilter = saved.projectFilter;
      }
      if (typeof saved.showCompleted === 'boolean') {
        this.showCompleted = saved.showCompleted;
      }
      if (Array.isArray(saved.collapsedIds)) {
        this.collapsedIds = new Set(
          saved.collapsedIds.filter((id): id is string => typeof id === 'string'),
        );
      }
      if (typeof saved.calendarMonth === 'string' && saved.calendarMonth.length >= 10) {
        this.calendarMonth = monthStart(saved.calendarMonth);
      }
      if (typeof saved.timelineOffsetWeeks === 'number' && Number.isFinite(saved.timelineOffsetWeeks)) {
        this.timelineOffsetWeeks = Math.trunc(saved.timelineOffsetWeeks);
      }
    }
    await super.setState(state, result);
    this.render();
  }

  requestRender(): void {
    if (this.renderTimer !== null) return;
    this.renderTimer = window.setTimeout(() => {
      this.renderTimer = null;
      this.render();
    }, 24);
  }

  private render(): void {
    this.contentEl.empty();
    this.contentEl.addClass('task-loom-view');

    if (!this.plugin.store.isLoaded) {
      this.contentEl.createDiv({
        cls: 'pl-loading',
        text: t('正在读取项目任务…', 'Loading project tasks…'),
      });
      return;
    }

    const tasks = this.plugin.store.getTasks();
    const projects = this.plugin.store.getProjects();
    if (this.projectFilter !== ALL_PROJECTS && !projects.some((project) => project.name === this.projectFilter)) {
      this.projectFilter = ALL_PROJECTS;
    }

    const openRequirements = tasks.filter(
      (task) => isRequirement(task) && !task.checked,
    ).length;
    const root = this.contentEl.createDiv({ cls: 'pl-root' });
    const header = root.createDiv({ cls: 'pl-header' });
    const brand = header.createDiv({ cls: 'pl-brand' });
    const mark = brand.createDiv({ cls: 'pl-brand-mark' });
    setIcon(mark, 'list-checks');
    const brandText = brand.createDiv({ cls: 'pl-brand-text' });
    brandText.createDiv({ cls: 'pl-brand-title', text: 'Task Loom' });
    brandText.createDiv({
      cls: 'pl-brand-sub',
      text: t(
        `${this.plugin.settings.projectsFolder} · ${projects.length} 个项目 · ${openRequirements} 条未完成需求`,
        `${this.plugin.settings.projectsFolder} · ${projects.length} projects · ${openRequirements} open requirements`,
      ),
    });

    const controls = header.createDiv({ cls: 'pl-controls' });
    this.renderProjectSelect(controls, projects, tasks, openRequirements);
    this.renderViewTabs(controls);

    const toggleLabel = controls.createEl('label', {
      cls: 'pl-toggle',
      attr: { title: t('在视图中显示已完成需求', 'Show completed requirements in views') },
    });
    const toggle = toggleLabel.createEl('input', { attr: { type: 'checkbox' } });
    toggle.checked = this.showCompleted;
    toggle.addEventListener('change', () => {
      this.showCompleted = toggle.checked;
      this.persist();
      this.render();
    });
    toggleLabel.createSpan({ text: t('显示已完成', 'Show completed') });

    createIconButton(
      controls,
      'refresh-cw',
      t('重新读取项目笔记', 'Reload project notes'),
      () => {
        void this.plugin.store.rebuild();
      },
      'pl-refresh-btn',
    );

    const body = root.createDiv({ cls: 'pl-body' });
    const ctx = this.buildContext(tasks, projects);
    switch (this.viewMode) {
      case 'list':
        renderListView(body, ctx);
        break;
      case 'board':
        renderBoardView(body, ctx);
        break;
      case 'calendar':
        renderCalendarView(body, ctx);
        break;
      case 'timeline':
        renderTimelineView(body, ctx);
        break;
    }
  }

  private renderProjectSelect(
    parent: HTMLElement,
    projects: ProjectInfo[],
    tasks: TaskNode[],
    totalOpen: number,
  ): void {
    const select = parent.createEl('select', {
      cls: 'pl-select',
      attr: { 'aria-label': t('按项目筛选', 'Filter by project') },
    });
    const allOption = select.createEl('option', {
      text: t(`全部项目 (${totalOpen})`, `All projects (${totalOpen})`),
    });
    allOption.value = ALL_PROJECTS;

    for (const project of projects) {
      const openCount = tasks.filter(
        (task) => task.project === project.name && isRequirement(task) && !task.checked,
      ).length;
      const option = select.createEl('option', {
        text: `${project.name} (${openCount})`,
      });
      option.value = project.name;
    }
    select.value = this.projectFilter;
    select.addEventListener('change', () => {
      this.projectFilter = select.value;
      this.persist();
      this.render();
    });
  }

  private renderViewTabs(parent: HTMLElement): void {
    const tabs = parent.createDiv({
      cls: 'pl-tabs',
      attr: { role: 'tablist', 'aria-label': t('视图切换', 'Switch view') },
    });
    for (const mode of VIEW_MODES) {
      const active = this.viewMode === mode.value;
      const button = tabs.createEl('button', {
        cls: `pl-tab ${active ? 'is-active' : ''}`.trim(),
        text: t(mode.zh, mode.en),
        attr: {
          type: 'button',
          role: 'tab',
          'aria-selected': String(active),
          'data-view': mode.value,
        },
      });
      button.addEventListener('click', () => {
        if (this.viewMode === mode.value) return;
        this.viewMode = mode.value;
        this.persist();
        this.render();
      });
    }
  }

  private buildContext(
    tasks: TaskNode[],
    projects: ProjectInfo[],
  ): ViewRenderContext {
    const actions: ViewActions = {
      toggleTask: (task) => {
        void this.plugin.toggleTask(task);
      },
      openDatePicker: (task) => this.openDatePicker(task),
      clearDue: (task) => {
        void this.plugin.setTaskDue(task, null);
      },
      openTask: (task) => {
        void this.plugin.openTask(task);
      },
      openMenu: (event, task) => this.openTaskMenu(event, task),
      openProject: (project) => {
        void this.plugin.openProject(project);
      },
      setDue: (task, iso) => {
        void this.plugin.setTaskDue(task, iso);
      },
      moveToBucket: (task, bucket) => {
        void this.plugin.moveTaskToBucket(task, bucket);
      },
    };

    return {
      app: this.app,
      tasks,
      projects,
      projectFilter: this.projectFilter,
      showCompleted: this.showCompleted,
      today: todayIso(),
      chinese: isChinese(),
      collapsedIds: this.collapsedIds,
      calendarMonth: this.calendarMonth,
      timelineOffsetWeeks: this.timelineOffsetWeeks,
      actions,
      toggleCollapsed: (id) => {
        if (this.collapsedIds.has(id)) this.collapsedIds.delete(id);
        else this.collapsedIds.add(id);
        this.render();
      },
      setCalendarMonth: (monthIso) => {
        this.calendarMonth = monthStart(monthIso);
        this.persist();
        this.render();
      },
      setTimelineOffset: (weeks) => {
        this.timelineOffsetWeeks = weeks;
        this.persist();
        this.render();
      },
    };
  }

  private openDatePicker(task: TaskNode): void {
    new DatePickerModal(this.app, {
      task,
      onPick: async (date) => {
        await this.plugin.setTaskDue(task, date);
      },
    }).open();
  }

  private openTaskMenu(event: MouseEvent, task: TaskNode): void {
    const menu = new Menu();
    menu.addItem((item) => {
      item
        .setTitle(t('打开笔记', 'Open note'))
        .setIcon('file-text')
        .onClick(() => {
          void this.plugin.openTask(task);
        });
    });
    menu.addItem((item) => {
      item
        .setTitle(t('安排日期…', 'Schedule date…'))
        .setIcon('calendar')
        .onClick(() => this.openDatePicker(task));
    });
    if (task.due) {
      menu.addItem((item) => {
        item
          .setTitle(t('清除日期', 'Clear date'))
          .setIcon('x')
          .onClick(() => {
            void this.plugin.setTaskDue(task, null);
          });
      });
    }
    menu.addSeparator();
    menu.addItem((item) => {
      item
        .setTitle(
          task.checked
            ? t('标记为未完成', 'Mark incomplete')
            : t('标记为完成', 'Mark complete'),
        )
        .setIcon(task.checked ? 'square' : 'check')
        .onClick(() => {
          void this.plugin.toggleTask(task);
        });
    });
    menu.showAtMouseEvent(event);
  }

  private persist(): void {
    this.app.workspace.requestSaveLayout();
  }
}
