import { ItemView, Menu, Notice, setIcon, WorkspaceLeaf } from 'obsidian';
import type { ViewStateResult } from 'obsidian';
import {
  boardBucket,
  formatShortDate,
  isStaleCalendarMonth,
  isValidIsoDate,
  monthStart,
  todayIso,
} from './dates.ts';
import {
  buildCalendarWindow,
  clampDateToCalendarWindow,
  normalizeCalendarMode,
  shiftCalendarAnchor,
} from './calendar-mode.ts';
import { CalendarCreateModal } from './calendar-create-modal.ts';
import { resolveDailyNotesConfig } from './daily-config.ts';
import { isChinese, t } from './i18n.ts';
import { isRequirement } from './parser.ts';
import { PreviewDrawer } from './preview-drawer.ts';
import type { PreviewTarget } from './preview-drawer.ts';
import { TaskPickerModal } from './task-picker-modal.ts';
import { normalizeYearScope } from './period.ts';
import type { YearScope } from './period.ts';
import {
  parseQuadrantMarkers,
  QUADRANTS,
  quadrantTitle,
  taskQuadrant,
} from './quadrant.ts';
import type { QuadrantId } from './quadrant.ts';
import { projectDisplayName } from './types.ts';
import type {
  BoardBucket,
  CalendarMode,
  GalleryState,
  ProjectInfo,
  TaskNode,
  ViewMode,
} from './types.ts';
import { renderBoardView } from './views/board-view.ts';
import { renderCalendarView } from './views/calendar-view.ts';
import {
  ALL_PROJECTS,
  canUseNativeDrag,
  createIconButton,
} from './views/context.ts';
import type { InlineCreateDraft, ViewActions, ViewRenderContext } from './views/context.ts';
import { renderListView } from './views/list-view.ts';
import { renderMatrixView } from './views/quadrant-view.ts';
import { renderQuarterView } from './views/quarter-view.ts';
import { timelineWeeksForWidth } from './views/timeline-model.ts';
import { renderTimelineView } from './views/timeline-view.ts';
import { renderYearView } from './views/year-view.ts';
import type TaskLoomPlugin from './main.ts';

export const VIEW_TYPE_TASK_LOOM = 'task-loom-view';

const VIEW_MODES: { value: ViewMode; zh: string; en: string }[] = [
  { value: 'list', zh: '层级清单', en: 'Hierarchy' },
  { value: 'board', zh: '需求看板', en: 'Board' },
  { value: 'calendar', zh: '日历', en: 'Calendar' },
  { value: 'timeline', zh: '时间线', en: 'Timeline' },
  { value: 'matrix', zh: '四象限', en: 'Matrix' },
  { value: 'quarter', zh: '季度', en: 'Quarter' },
  { value: 'year', zh: '年度', en: 'Year' },
];

export class TaskLoomView extends ItemView {
  private readonly plugin: TaskLoomPlugin;
  private viewMode: ViewMode = 'list';
  private projectFilter = ALL_PROJECTS;
  private showCompleted = false;
  private showBacklog = true;
  private collapsedIds = new Set<string>();
  private expandedQuadrants = new Set<QuadrantId>();
  private lastQuadrantMaxItems: number | null = null;
  private calendarMonth = monthStart(todayIso());
  private calendarMode: CalendarMode = 'month';
  private calendarAnchor = todayIso();
  private selectedDate = todayIso();
  private calendarScrollTop = 0;
  private inlineDraft: InlineCreateDraft | null = null;
  private lastCreatedProject: string | null = null;
  private lastCalendarDayClick: { iso: string; at: number } | null = null;
  private checkRestoredCalendar = true;
  private timelineOffsetWeeks = 0;
  private timelineWeeks = 4;
  private quarterAnchor = todayIso();
  private yearAnchor = todayIso();
  private yearScope: YearScope = 'full';
  private isCompactPane = false;
  private renderTimer: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private previewDrawer: PreviewDrawer | null = null;
  private viewEl: HTMLElement | null = null;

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
    this.viewEl = this.contentEl.createDiv({ cls: 'pl-view' });
    this.plugin.views.add(this);
    this.previewDrawer = new PreviewDrawer(this.app, this.contentEl, this, {
      ownerLeaf: this.leaf,
      onOpenInTab: (target) => {
        void this.plugin.openInNewTab(target.filePath, target.line);
      },
      onNoteSaved: () => {
        void this.plugin.store.rebuild();
      },
    });
    this.registerEvent(
      this.app.vault.on('modify', (file) => {
        if (this.previewDrawer?.currentFilePath === file.path) {
          this.previewDrawer.refresh();
        }
      }),
    );
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.updateSizeClasses());
      this.resizeObserver.observe(this.contentEl);
    }
    this.updateSizeClasses();
    await this.plugin.store.ensureLoaded();
    this.render();
  }

  async onClose(): Promise<void> {
    this.plugin.views.delete(this);
    await this.previewDrawer?.destroy();
    this.previewDrawer = null;
    this.viewEl = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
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
      showBacklog: this.showBacklog,
      calendarMonth: this.calendarMonth,
      calendarMode: this.calendarMode,
      calendarAnchor: this.calendarAnchor,
      selectedDate: this.selectedDate,
      timelineOffsetWeeks: this.timelineOffsetWeeks,
      quarterAnchor: this.quarterAnchor,
      yearAnchor: this.yearAnchor,
      yearScope: this.yearScope,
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
      if (typeof saved.showBacklog === 'boolean') {
        this.showBacklog = saved.showBacklog;
      }
      if (Array.isArray(saved.collapsedIds)) {
        this.collapsedIds = new Set(
          saved.collapsedIds.filter((id): id is string => typeof id === 'string'),
        );
      }
      this.calendarMode = normalizeCalendarMode(saved.calendarMode);
      const savedMonth = typeof saved.calendarMonth === 'string' && saved.calendarMonth.length >= 10
        ? monthStart(saved.calendarMonth)
        : null;
      if (savedMonth) {
        this.calendarMonth = savedMonth;
        this.checkRestoredCalendar = true;
      }
      if (typeof saved.selectedDate === 'string' && isValidIsoDate(saved.selectedDate)) {
        this.selectedDate = saved.selectedDate;
      }
      if (typeof saved.calendarAnchor === 'string' && isValidIsoDate(saved.calendarAnchor)) {
        this.calendarAnchor = saved.calendarAnchor;
      } else if (
        savedMonth
        && typeof saved.selectedDate === 'string'
        && isValidIsoDate(saved.selectedDate)
        && saved.selectedDate.slice(0, 7) === savedMonth.slice(0, 7)
      ) {
        this.calendarAnchor = saved.selectedDate;
      } else if (savedMonth) {
        this.calendarAnchor = savedMonth;
      }
      this.calendarMonth = monthStart(this.calendarAnchor);
      if (typeof saved.timelineOffsetWeeks === 'number' && Number.isFinite(saved.timelineOffsetWeeks)) {
        this.timelineOffsetWeeks = Math.trunc(saved.timelineOffsetWeeks);
      }
      if (typeof saved.quarterAnchor === 'string' && isValidIsoDate(saved.quarterAnchor)) {
        this.quarterAnchor = saved.quarterAnchor;
      }
      if (typeof saved.yearAnchor === 'string' && isValidIsoDate(saved.yearAnchor)) {
        this.yearAnchor = saved.yearAnchor;
      }
      if (saved.yearScope !== undefined) {
        this.yearScope = normalizeYearScope(saved.yearScope);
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

  private updateSizeClasses(): void {
    const width = this.contentEl.clientWidth;
    const height = this.contentEl.clientHeight;
    if (width <= 0 && height <= 0) return;
    const previous = this.contentEl.className;
    if (height > 0) {
      this.contentEl.classList.toggle('is-short', height < 470);
      this.contentEl.classList.toggle('is-very-short', height < 370);
    }
    if (width > 0) {
      this.timelineWeeks = timelineWeeksForWidth(width);
      this.isCompactPane = width <= 940;
      this.contentEl.classList.toggle('is-narrow-pane', width <= 600);
      this.contentEl.classList.toggle('is-compact-pane', width <= 760);
      this.contentEl.classList.toggle('is-stacked-pane', width <= 760);
      this.contentEl.classList.toggle('is-timeline-1w', this.timelineWeeks === 1);
      this.contentEl.classList.toggle('is-timeline-2w', this.timelineWeeks === 2);
      this.contentEl.classList.toggle('is-timeline-4w', this.timelineWeeks === 4);
    }
    if (previous !== this.contentEl.className && this.plugin.store?.isLoaded) {
      this.requestRender();
    }
  }

  private render(): void {
    if (this.lastQuadrantMaxItems !== this.plugin.settings.quadrantMaxItems) {
      if (this.lastQuadrantMaxItems !== null) this.expandedQuadrants.clear();
      this.lastQuadrantMaxItems = this.plugin.settings.quadrantMaxItems;
    }
    const host = this.viewEl ?? this.contentEl;
    if (this.viewMode !== 'calendar' && this.inlineDraft) {
      this.inlineDraft = null;
    }
    host.empty();
    this.previewDrawer?.mount();
    this.contentEl.addClass('task-loom-view');
    this.updateSizeClasses();

    if (!this.plugin.store.isLoaded) {
      host.createDiv({
        cls: 'pl-loading',
        text: t('正在读取项目任务…', 'Loading project tasks…'),
      });
      return;
    }

    const tasks = this.plugin.store.getTasks();
    const projects = this.plugin.store.getProjects();
    this.applyStaleCalendarReset(tasks);
    if (this.projectFilter !== ALL_PROJECTS && !projects.some((project) => project.name === this.projectFilter)) {
      this.projectFilter = ALL_PROJECTS;
    }

    const openRequirements = tasks.filter(
      (task) => isRequirement(task) && !task.checked,
    ).length;
    const dailyOpen = tasks.filter(
      (task) => task.source === 'daily' && isRequirement(task) && !task.checked,
    ).length;
    const projectCount = projects.filter((project) => project.kind !== 'daily').length;
    const projectOpen = openRequirements - dailyOpen;
    const root = host.createDiv({ cls: 'pl-root' });
    const header = root.createDiv({ cls: 'pl-header' });
    const brand = header.createDiv({
      cls: 'pl-brand',
      attr: { title: this.plugin.settings.projectsFolder },
    });
    const mark = brand.createDiv({ cls: 'pl-brand-mark' });
    setIcon(mark, 'list-checks');
    const brandText = brand.createDiv({ cls: 'pl-brand-text' });
    brandText.createDiv({ cls: 'pl-brand-title', text: 'Task Loom' });
    brandText.createDiv({
      cls: 'pl-brand-sub',
      text: dailyOpen > 0
        ? t(
          `${projectCount} 个项目 · ${projectOpen} 条需求 · ${dailyOpen} 条日报/Thino`,
          `${projectCount} projects · ${projectOpen} requirements · ${dailyOpen} daily/Thino`,
        )
        : t(
          `${projectCount} 个项目 · ${openRequirements} 条未完成`,
          `${projectCount} projects · ${openRequirements} open`,
        ),
    });

    const controls = header.createDiv({ cls: 'pl-controls' });
    this.renderProjectMenu(controls, projects, tasks, openRequirements);
    this.renderViewTabs(controls);
    this.renderCompletedToggle(controls);
    createIconButton(
      controls,
      'clock',
      t('打开日计划', 'Open day plan'),
      () => {
        void this.plugin.activateDayPlan();
      },
      'pl-dayplan-btn',
    );
    createIconButton(
      controls,
      'plus',
      t('快速收集到日报 / Thino', 'Quick capture to daily / Thino'),
      () => this.plugin.openQuickCapture(),
      'pl-capture-btn',
    );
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
      case 'matrix':
        renderMatrixView(body, ctx);
        break;
      case 'quarter':
        renderQuarterView(body, ctx);
        break;
      case 'year':
        renderYearView(body, ctx);
        break;
    }
  }

  private renderProjectMenu(
    parent: HTMLElement,
    projects: ProjectInfo[],
    tasks: TaskNode[],
    totalOpen: number,
  ): void {
    const projectCount = (projectName: string): number =>
      tasks.filter(
        (task) => task.project === projectName && isRequirement(task) && !task.checked,
      ).length;
    const current = this.projectFilter === ALL_PROJECTS
      ? null
      : projects.find((project) => project.name === this.projectFilter) ?? null;
    const visibleCount = current ? projectCount(current.name) : totalOpen;
    const currentLabel = current
      ? projectDisplayName(current.name, isChinese())
      : t('全部项目', 'All projects');

    const button = parent.createEl('button', {
      cls: `pl-filter-btn ${current ? 'is-active' : ''}`.trim(),
      attr: {
        type: 'button',
        'aria-label': t('按项目筛选', 'Filter by project'),
        title: t('按项目筛选', 'Filter by project'),
      },
    });
    const folderIcon = button.createSpan({ cls: 'pl-filter-icon' });
    setIcon(folderIcon, 'folder');
    button.createSpan({
      cls: 'pl-filter-label',
      text: currentLabel,
    });
    button.createSpan({ cls: 'pl-filter-count', text: String(visibleCount) });
    const chevron = button.createSpan({ cls: 'pl-filter-chevron' });
    setIcon(chevron, 'chevron-down');

    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const menu = new Menu();
      menu.addItem((item) => {
        item
          .setTitle(`${t('全部项目', 'All projects')} (${totalOpen})`)
          .setChecked(this.projectFilter === ALL_PROJECTS)
          .onClick(() => {
            if (this.projectFilter === ALL_PROJECTS) return;
            this.projectFilter = ALL_PROJECTS;
            this.persist();
            this.render();
          });
      });
      if (projects.length > 0) menu.addSeparator();
      for (const project of projects) {
        const displayName = projectDisplayName(project.name, isChinese());
        menu.addItem((item) => {
          item
            .setTitle(`${displayName} (${projectCount(project.name)})`)
            .setChecked(this.projectFilter === project.name)
            .onClick(() => {
              if (this.projectFilter === project.name) return;
              this.projectFilter = project.name;
              this.persist();
              this.render();
            });
        });
      }
      menu.showAtMouseEvent(event);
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

  private renderCompletedToggle(parent: HTMLElement): void {
    const calendarMode = this.viewMode === 'calendar';
    const checked = calendarMode
      ? !this.plugin.settings.calendarHideCompleted
      : this.showCompleted;
    const button = parent.createEl('button', {
      cls: 'pl-switch',
      attr: {
        type: 'button',
        role: 'switch',
        'aria-checked': String(checked),
        title: calendarMode
          ? t(
            '在日历中显示已完成需求（与「日历中隐藏已完成任务」设置同步）',
            'Show completed tasks in the calendar (mirrors the “Hide completed tasks in calendar” setting)',
          )
          : t('在视图中显示已完成需求', 'Show completed requirements in views'),
        'aria-label': t('显示已完成', 'Show completed'),
      },
    });
    const track = button.createSpan({ cls: 'pl-switch-track' });
    track.createSpan({ cls: 'pl-switch-thumb' });
    button.createSpan({
      cls: 'pl-switch-label pl-switch-label-full',
      text: t('显示已完成', 'Show completed'),
    });
    button.createSpan({
      cls: 'pl-switch-label pl-switch-label-short',
      text: t('已完成', 'Done'),
    });
    button.addEventListener('click', () => {
      if (calendarMode) {
        void this.plugin.updateSettings({
          calendarHideCompleted: !this.plugin.settings.calendarHideCompleted,
        });
        return;
      }
      this.showCompleted = !this.showCompleted;
      this.persist();
      this.render();
    });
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
      openDatePickerAt: (task, iso) => {
        this.plugin.openTaskTimeModal(task, isValidIsoDate(iso) ? iso : undefined);
      },
      openSchedulePicker: (dateIso, candidates) => this.openSchedulePicker(dateIso, candidates),
      clearDue: (task) => {
        void this.plugin.setTaskDue(task, null);
      },
      openTask: (task, event) => {
        void this.plugin.openTask(task, event);
      },
      openMenu: (event, task) => this.openTaskMenu(event, task),
      openProject: (project, event) => {
        void this.plugin.openProject(project, event);
      },
      setDue: (task, iso) => {
        void this.plugin.setTaskDue(task, iso);
      },
      setDateRange: (task, startDate, endDate) => {
        void this.plugin.setTaskSchedule(task, {
          title: task.displayText,
          startDate,
          endDate,
          start: task.timeStart,
          end: task.timeEnd,
        });
      },
      moveToBucket: (task, bucket) => {
        void this.plugin.moveTaskToBucket(task, bucket);
      },
      openCreateTask: (start, end) => {
        this.openCalendarCreate(start, end);
      },
      setQuadrant: (task, quadrant) => {
        void this.plugin.setTaskQuadrant(task, quadrant);
      },
      clearQuadrant: (task) => {
        void this.plugin.clearTaskQuadrant(task);
      },
      openQuarter: (iso) => {
        if (!isValidIsoDate(iso)) return;
        this.quarterAnchor = iso;
        this.viewMode = 'quarter';
        this.inlineDraft = null;
        this.persist();
        this.render();
      },
      openMonth: (iso) => {
        if (!isValidIsoDate(iso)) return;
        const month = monthStart(iso);
        const today = todayIso();
        this.calendarMode = 'month';
        this.calendarMonth = month;
        this.selectedDate = today.slice(0, 7) === month.slice(0, 7) ? today : month;
        this.calendarAnchor = this.selectedDate;
        this.calendarScrollTop = 0;
        this.viewMode = 'calendar';
        this.inlineDraft = null;
        this.persist();
        this.render();
      },
    };

    return {
      app: this.app,
      tasks,
      projects,
      projectFilter: this.projectFilter,
      showCompleted: this.showCompleted,
      showBacklog: this.showBacklog,
      isCompactPane: this.isCompactPane,
      touchDragEnabled: this.plugin.settings.touchDrag,
      today: todayIso(),
      chinese: isChinese(),
      thisWeekMode: this.plugin.settings.thisWeekMode,
      quadrantUrgentDays: this.plugin.settings.quadrantUrgentDays,
      quadrantMaxItems: this.plugin.settings.quadrantMaxItems,
      expandedQuadrants: this.expandedQuadrants,
      boardLabels: this.plugin.settings.boardLabels,
      collapsedIds: this.collapsedIds,
      calendarMonth: this.calendarMonth,
      calendarMode: this.calendarMode,
      calendarAnchor: this.calendarAnchor,
      calendarHideCompleted: this.plugin.settings.calendarHideCompleted,
      selectedDate: this.selectedDate,
      calendarScrollTop: this.calendarScrollTop,
      timelineOffsetWeeks: this.timelineOffsetWeeks,
      timelineWeeks: this.timelineWeeks,
      quarterAnchor: this.quarterAnchor,
      yearAnchor: this.yearAnchor,
      yearScope: this.yearScope,
      inlineCreate: this.inlineDraft,
      actions,
      startInlineCreate: (start, end) => {
        if (!isValidIsoDate(start) || !isValidIsoDate(end)) return;
        const rangeStart = start <= end ? start : end;
        const rangeEnd = start <= end ? end : start;
        const window = buildCalendarWindow(this.calendarMode, this.calendarAnchor, todayIso());
        const inWindow = rangeStart >= window.start && rangeEnd <= window.end;
        if (!inWindow) {
          this.calendarAnchor = rangeStart;
          this.calendarMonth = monthStart(rangeStart);
          this.calendarScrollTop = 0;
        }
        this.selectedDate = rangeStart;
        this.inlineDraft = { start: rangeStart, end: rangeEnd, title: '' };
        this.render();
      },
      cancelInlineCreate: () => {
        if (!this.inlineDraft) return;
        this.inlineDraft = null;
        this.render();
      },
      updateInlineCreateTitle: (title) => {
        if (!this.inlineDraft) return;
        this.inlineDraft.title = title;
      },
      submitInlineCreate: (start, end, title) => {
        this.submitInlineCreate(start, end, title);
      },
      editInlineCreate: (start, end, title) => {
        this.inlineDraft = null;
        this.render();
        this.openCalendarCreate(start, end, title);
      },
      toggleCollapsed: (id) => {
        if (this.collapsedIds.has(id)) this.collapsedIds.delete(id);
        else this.collapsedIds.add(id);
        this.render();
      },
      toggleQuadrantExpanded: (quadrant) => {
        if (this.expandedQuadrants.has(quadrant)) this.expandedQuadrants.delete(quadrant);
        else this.expandedQuadrants.add(quadrant);
        this.render();
      },
      toggleBacklog: () => {
        this.showBacklog = !this.showBacklog;
        this.persist();
        this.render();
      },
      setCalendarMode: (mode) => {
        const nextMode = normalizeCalendarMode(mode);
        if (nextMode === this.calendarMode) return;
        const today = todayIso();
        const anchor = isValidIsoDate(this.selectedDate) ? this.selectedDate : today;
        const window = buildCalendarWindow(nextMode, anchor, today);
        this.calendarMode = nextMode;
        this.calendarAnchor = anchor;
        this.calendarMonth = monthStart(anchor);
        this.selectedDate = clampDateToCalendarWindow(window, anchor);
        this.calendarScrollTop = 0;
        this.inlineDraft = null;
        this.persist();
        this.render();
      },
      shiftCalendar: (delta) => {
        if (!Number.isFinite(delta) || delta === 0) return;
        const today = todayIso();
        const direction = delta > 0 ? 1 : -1;
        let anchor = this.calendarAnchor;
        for (let index = 0; index < Math.abs(Math.trunc(delta)); index += 1) {
          anchor = shiftCalendarAnchor(this.calendarMode, anchor, direction);
        }
        const window = buildCalendarWindow(this.calendarMode, anchor, today);
        this.calendarAnchor = anchor;
        this.calendarMonth = monthStart(anchor);
        this.selectedDate = clampDateToCalendarWindow(window, anchor);
        this.calendarScrollTop = 0;
        this.inlineDraft = null;
        this.persist();
        this.render();
      },
      goCalendarToday: () => {
        const today = todayIso();
        const window = buildCalendarWindow(this.calendarMode, today, today);
        this.calendarAnchor = today;
        this.calendarMonth = monthStart(today);
        this.selectedDate = clampDateToCalendarWindow(window, today);
        this.calendarScrollTop = 0;
        this.inlineDraft = null;
        this.persist();
        this.render();
      },
      selectDate: (iso) => {
        if (!isValidIsoDate(iso)) return;
        const window = buildCalendarWindow(this.calendarMode, this.calendarAnchor, todayIso());
        const inFocus = iso >= window.focusStart && iso <= window.focusEnd;
        if (!inFocus) {
          this.calendarAnchor = iso;
          this.calendarMonth = monthStart(iso);
          this.calendarScrollTop = 0;
        }
        this.selectedDate = iso;
        this.inlineDraft = null;
        this.persist();
        this.render();
      },
      registerCalendarDayClick: (iso) => {
        if (!isValidIsoDate(iso)) return false;
        const now = Date.now();
        const previous = this.lastCalendarDayClick;
        if (previous && previous.iso === iso && now - previous.at <= 450) {
          this.lastCalendarDayClick = null;
          return true;
        }
        this.lastCalendarDayClick = { iso, at: now };
        return false;
      },
      setCalendarScrollTop: (top) => {
        this.calendarScrollTop = top;
      },
      setTimelineOffset: (weeks) => {
        this.timelineOffsetWeeks = weeks;
        this.persist();
        this.render();
      },
      setQuarterAnchor: (iso) => {
        if (!isValidIsoDate(iso)) return;
        this.quarterAnchor = iso;
        this.persist();
        this.render();
      },
      setYearAnchor: (iso) => {
        if (!isValidIsoDate(iso)) return;
        this.yearAnchor = iso;
        this.persist();
        this.render();
      },
      setYearScope: (scope) => {
        this.yearScope = normalizeYearScope(scope);
        this.persist();
        this.render();
      },
    };
  }

  private openDatePicker(task: TaskNode): void {
    this.plugin.openTaskTimeModal(
      task,
      task.due ?? task.start ?? (this.viewMode === 'calendar' ? this.selectedDate : undefined),
    );
  }

  private openSchedulePicker(dateIso: string, candidates: TaskNode[]): void {
    const targetDate = isValidIsoDate(dateIso) ? dateIso : todayIso();
    const tasks = candidates
      .filter((task) => isRequirement(task) && !task.checked && !task.due)
      .slice()
      .sort((a, b) => (
        a.project.localeCompare(b.project, 'zh-CN') || a.line - b.line
      ));
    if (tasks.length === 0) {
      new Notice(t('没有未排期的需求。', 'No unscheduled requirements.'));
      return;
    }
    new TaskPickerModal(this.app, {
      date: targetDate,
      tasks,
      onConfirm: async (picked) => {
        const ok = await this.plugin.setTasksDue(picked, targetDate);
        if (!ok) return false;
        this.calendarAnchor = targetDate;
        this.calendarMonth = monthStart(targetDate);
        this.selectedDate = targetDate;
        this.calendarScrollTop = 0;
        this.persist();
        new Notice(
          t(
            `已把 ${picked.length} 条需求安排到 ${formatShortDate(targetDate)}。`,
            `Scheduled ${picked.length} requirements for ${formatShortDate(targetDate)}.`,
          ),
        );
        return true;
      },
    }).open();
  }

  private submitInlineCreate(startIso: string, endIso: string, rawTitle: string): void {
    const title = rawTitle.trim();
    if (!title) {
      new Notice(t('请输入任务名称。', 'Enter a task title.'));
      return;
    }
    const start = isValidIsoDate(startIso) ? startIso : todayIso();
    const end = isValidIsoDate(endIso) ? endIso : start;
    const previous = this.inlineDraft;
    this.inlineDraft = null;
    this.render();
    void (async () => {
      const ok = await this.plugin.createScheduledTask({ kind: 'daily' }, title, start, end);
      if (!ok) {
        this.inlineDraft = previous ?? { start, end, title };
        this.render();
        return;
      }
      this.calendarAnchor = start;
      this.calendarMonth = monthStart(start);
      this.selectedDate = start;
      this.calendarScrollTop = 0;
      this.persist();
      this.render();
    })();
  }

  private openCalendarCreate(startIso: string, endIso: string, initialTitle = ''): void {
    const start = isValidIsoDate(startIso) ? startIso : todayIso();
    const end = isValidIsoDate(endIso) ? endIso : start;
    if (this.inlineDraft) {
      this.inlineDraft = null;
      this.render();
    }
    const projects = this.plugin.store.getProjects()
      .filter((project) => project.kind !== 'daily' && Boolean(project.homeNotePath));
    const preferred = this.projectFilter !== ALL_PROJECTS
      ? this.projectFilter
      : this.lastCreatedProject;
    const defaultProject = projects.find((project) => project.name === preferred)
      ?? projects[0]
      ?? null;
    new CalendarCreateModal(this.app, {
      start,
      end,
      initialTitle,
      projects,
      defaultProject,
      dailyFolder: resolveDailyNotesConfig(this.app, this.plugin.settings).folder,
      onSubmit: async ({ destination, title, start: rangeStart, end: rangeEnd }) => {
        const ok = await this.plugin.createScheduledTask(
          destination,
          title,
          rangeStart,
          rangeEnd,
        );
        if (!ok) return false;
        if (destination.kind === 'project') {
          this.lastCreatedProject = destination.project.name;
        }
        this.calendarAnchor = rangeStart;
        this.calendarMonth = monthStart(rangeStart);
        this.selectedDate = rangeStart;
        this.calendarScrollTop = 0;
        this.persist();
        this.render();
        return true;
      },
    }).open();
  }

  private applyStaleCalendarReset(tasks: TaskNode[]): void {
    if (!this.checkRestoredCalendar) return;
    this.checkRestoredCalendar = false;
    if (this.calendarMode !== 'month') return;
    const today = todayIso();
    const month = monthStart(this.calendarAnchor);
    if (!isStaleCalendarMonth(month, today, tasks)) return;
    this.calendarAnchor = today;
    this.calendarMonth = monthStart(today);
    this.selectedDate = today;
    this.calendarScrollTop = 0;
    this.persist();
  }

  async openPreview(target: PreviewTarget): Promise<void> {
    await this.previewDrawer?.open(target);
  }

  private openTaskMenu(event: MouseEvent, task: TaskNode): void {
    const menu = new Menu();
    menu.addItem((item) => {
      item
        .setTitle(t('在抽屉中预览', 'Preview in drawer'))
        .setIcon('file-text')
        .onClick(() => {
          void this.plugin.openTask(task, undefined, 'drawer');
        });
    });
    menu.addItem((item) => {
      item
        .setTitle(t('编辑任务', 'Edit task'))
        .setIcon('pencil')
        .onClick(() => {
          void this.openPreview({
            filePath: task.filePath,
            line: task.line,
            highlightText: task.displayText,
            edit: true,
          });
        });
    });
    menu.addItem((item) => {
      item
        .setTitle(t('在新标签页打开', 'Open in new tab'))
        .setIcon('external-link')
        .onClick(() => {
          void this.plugin.openTask(task, undefined, 'tab');
        });
    });
    menu.addItem((item) => {
      item
        .setTitle(t('安排日期…', 'Schedule date…'))
        .setIcon('calendar')
        .onClick(() => this.openDatePicker(task));
    });
    menu.addItem((item) => {
      item
        .setTitle(t('安排时间…', 'Schedule time…'))
        .setIcon('clock')
        .onClick(() => {
          this.plugin.openTaskTimeModal(
            task,
            this.viewMode === 'calendar' ? this.selectedDate : undefined,
          );
        });
    });
    if (task.timeStart) {
      menu.addItem((item) => {
        item
          .setTitle(t('清除时间', 'Clear time'))
          .setIcon('x')
          .onClick(() => {
            void this.plugin.setTaskTime(task, null, null);
          });
      });
    }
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
    const currentQuadrant = taskQuadrant(task, todayIso(), this.plugin.settings.quadrantUrgentDays);
    for (const quadrant of QUADRANTS) {
      menu.addItem((item) => {
        item
          .setTitle(
            t(
              `四象限：${quadrantTitle(quadrant, true)}`,
              `Quadrant: ${quadrantTitle(quadrant, false)}`,
            ),
          )
          .setChecked(currentQuadrant === quadrant)
          .onClick(() => {
            void this.plugin.setTaskQuadrant(task, quadrant);
          });
      });
    }
    const explicitMarkers = parseQuadrantMarkers(task.text);
    if (explicitMarkers.important !== null || explicitMarkers.urgent !== null) {
      menu.addItem((item) => {
        item
          .setTitle(t('恢复自动四象限判断', 'Reset quadrant to automatic'))
          .setIcon('rotate-ccw')
          .onClick(() => {
            void this.plugin.clearTaskQuadrant(task);
          });
      });
    }
    if (this.isCompactPane || !canUseNativeDrag()) {
      menu.addSeparator();
      const today = todayIso();
      const currentBucket = boardBucket(
        task,
        today,
        this.plugin.settings.thisWeekMode,
      );
      const moves: { bucket: BoardBucket; zh: string; en: string }[] = [
        { bucket: 'today', zh: '移到今天', en: 'Move to today' },
        { bucket: 'tomorrow', zh: '移到明天', en: 'Move to tomorrow' },
        { bucket: 'this-week', zh: '移到本周', en: 'Move to this week' },
        { bucket: 'later', zh: '移到以后', en: 'Move to later' },
        { bucket: 'no-date', zh: '移到未排期', en: 'Move to unscheduled' },
      ];
      for (const move of moves) {
        const customLabel = this.plugin.settings.boardLabels[move.bucket]?.trim();
        menu.addItem((item) => {
          item
            .setTitle(
              customLabel
                ? t(`移到${customLabel}`, `Move to ${customLabel}`)
                : t(move.zh, move.en),
            )
            .setChecked(currentBucket === move.bucket)
            .onClick(() => {
              void this.plugin.moveTaskToBucket(task, move.bucket);
            });
        });
      }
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
    menu.addSeparator();
    menu.addItem((item) => {
      item
        .setTitle(t('删除任务…', 'Delete task…'))
        .setIcon('trash-2')
        .setWarning(true)
        .onClick(() => {
          this.plugin.confirmDeleteTask(task);
        });
    });
    menu.showAtMouseEvent(event);
  }

  private persist(): void {
    this.app.workspace.requestSaveLayout();
  }
}
