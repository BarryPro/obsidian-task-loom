import { Notice, Plugin, TFile } from 'obsidian';
import { normalizeBoardLabels } from './board.ts';
import {
  appendThinoMemo,
  defaultDailySkeleton,
  fillDailyTemplate,
  insertDailyTaskBlock,
  insertDailyScheduledTask,
  insertDailyTodoTask,
  insertProjectRequirement,
} from './capture.ts';
import { QuickCaptureModal } from './capture-modal.ts';
import type { CapturePayload } from './capture-modal.ts';
import type { CalendarCreateDestination } from './calendar-create-modal.ts';
import { dailyNotePathFor, resolveDailyNotesConfig } from './daily-config.ts';
import { normalizeDailyNotesRange } from './daily.ts';
import { defaultTimeRange } from './day-plan.ts';
import { DayPlanTaskModal } from './day-plan-modal.ts';
import type { DayPlanTimePayload } from './day-plan-modal.ts';
import { DayPlanView, VIEW_TYPE_TASK_LOOM_DAY } from './day-plan-view.ts';
import { DeleteTaskModal } from './delete-task-modal.ts';
import {
  bucketDropDate,
  formatTaskSchedule,
  formatShortDate,
  isValidIsoDate,
  normalizeThisWeekMode,
  todayIso,
} from './dates.ts';
import { t } from './i18n.ts';
import { normalizeOpenFileMode, shouldOpenInDrawer } from './open-mode.ts';
import type { OpenFileMode } from './open-mode.ts';
import {
  dateUrgency,
  normalizeQuadrantMaxItems,
  normalizeQuadrantUrgentDays,
} from './quadrant.ts';
import type { QuadrantId } from './quadrant.ts';
import { descendantTasks, taskMap } from './parser.ts';
import { TaskStore } from './store.ts';
import { TaskLoomSettingTab } from './settings.ts';
import {
  endTimeFor,
  formatTimeToken,
  migrateLegacyDayPlanHours,
  normalizeDayPlanActiveRange,
  normalizeDayPlanDefaultMinutes,
  normalizeEndTimeText,
  normalizeTimeText,
  stripTimePrefix,
  timeToMinutes,
} from './time.ts';
import { normalizeTouchDragSetting } from './views/touch-drag.ts';
import {
  DEFAULT_PROJECTS_FOLDER,
  DEFAULT_SETTINGS,
} from './types.ts';
import type {
  BoardBucket,
  ProjectInfo,
  TaskLoomSettings,
  TaskNode,
} from './types.ts';
import { TaskLoomView, VIEW_TYPE_TASK_LOOM } from './view.ts';
import {
  extractTaskBlock,
  removeTaskBlock,
  clearQuadrantInLine,
  rewriteLine,
  setDateRangeInLine,
  setQuadrantInLine,
  setDueDateInLine,
  setScheduleInLine,
  setTimeInLine,
  toggleCheckboxInLine,
} from './writeback.ts';

function currentTimeLabel(now: Date = new Date()): string {
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function cloneDefaults(): TaskLoomSettings {
  return {
    ...DEFAULT_SETTINGS,
    excludedFolders: [...DEFAULT_SETTINGS.excludedFolders],
    boardLabels: { ...DEFAULT_SETTINGS.boardLabels },
  };
}

export default class TaskLoomPlugin extends Plugin {
  settings: TaskLoomSettings = cloneDefaults();
  store!: TaskStore;
  readonly views = new Set<TaskLoomView>();
  readonly dayViews = new Set<DayPlanView>();

  async onload(): Promise<void> {
    await this.loadSettings();
    this.store = new TaskStore(
      this.app,
      () => this.settings,
      () => this.refreshViews(),
    );

    this.registerView(
      VIEW_TYPE_TASK_LOOM,
      (leaf) => new TaskLoomView(leaf, this),
    );
    this.registerView(
      VIEW_TYPE_TASK_LOOM_DAY,
      (leaf) => new DayPlanView(leaf, this),
    );
    this.addRibbonIcon('list-checks', 'Task Loom', () => {
      void this.activateView();
    });
    this.addRibbonIcon('clock', t('Task Loom 日计划', 'Task Loom day plan'), () => {
      void this.activateDayPlan();
    });
    this.addCommand({
      id: 'open-view',
      name: t('打开项目任务视图', 'Open project tasks view'),
      callback: () => {
        void this.activateView();
      },
    });
    this.addCommand({
      id: 'refresh',
      name: t('重新读取项目任务', 'Reload project tasks'),
      callback: () => {
        void this.store.rebuild();
      },
    });
    this.addCommand({
      id: 'open-day-plan',
      name: t('打开日计划（侧边栏）', 'Open day plan (sidebar)'),
      callback: () => {
        void this.activateDayPlan();
      },
    });
    this.addCommand({
      id: 'quick-capture',
      name: t('快速收集到日报 / Thino', 'Quick capture to daily note / Thino'),
      callback: () => {
        this.openQuickCapture();
      },
    });
    this.addSettingTab(new TaskLoomSettingTab(this.app, this));

    this.registerEvent(
      this.app.metadataCache.on('changed', (file) => {
        this.store.queueMetadataChange(file);
      }),
    );
    this.registerEvent(
      this.app.vault.on('create', (file) => {
        this.store.queuePathChange(file.path);
      }),
    );
    this.registerEvent(
      this.app.vault.on('delete', (file) => {
        this.store.queuePathChange(file.path);
      }),
    );
    this.registerEvent(
      this.app.vault.on('rename', (file, oldPath) => {
        this.store.queuePathChange(file.path);
        this.store.queuePathChange(oldPath);
      }),
    );

    void this.store.rebuild();
  }

  onunload(): void {
    this.store?.dispose();
  }

  async activateView(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_TASK_LOOM);
    const existingLeaf = existing[0];
    if (existingLeaf) {
      await this.app.workspace.revealLeaf(existingLeaf);
      return;
    }
    const leaf = this.app.workspace.getLeaf('tab');
    await leaf.setViewState({ type: VIEW_TYPE_TASK_LOOM, active: true });
    await this.app.workspace.revealLeaf(leaf);
  }

  async activateDayPlan(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_TASK_LOOM_DAY);
    const existingLeaf = existing[0];
    if (existingLeaf) {
      await this.app.workspace.revealLeaf(existingLeaf);
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false) ?? this.app.workspace.getLeaf('tab');
    await leaf.setViewState({ type: VIEW_TYPE_TASK_LOOM_DAY, active: true });
    await this.app.workspace.revealLeaf(leaf);
  }

  async toggleTask(task: TaskNode): Promise<boolean> {
    const target = !task.checked;
    return this.updateTaskLine(
      task,
      (line) => toggleCheckboxInLine(line, target),
      t('更新完成状态失败', 'Could not update completion'),
    );
  }

  async setTaskDue(task: TaskNode, date: string | null): Promise<boolean> {
    if (date !== null && !isValidIsoDate(date)) {
      new Notice(t('日期格式无效。', 'Invalid date.'));
      return false;
    }
    return this.updateTaskLine(
      task,
      (line) => setDueDateInLine(line, date),
      t('更新日期失败', 'Could not update date'),
    );
  }

  async setTaskQuadrant(task: TaskNode, quadrant: QuadrantId): Promise<boolean> {
    const defaultUrgent = dateUrgency(
      { due: task.due, start: task.start, dailyDate: task.dailyDate },
      todayIso(),
      this.settings.quadrantUrgentDays,
    );
    return this.updateTaskLine(
      task,
      (line) => setQuadrantInLine(line, quadrant, defaultUrgent),
      t('更新四象限分类失败', 'Could not update quadrant'),
    );
  }

  async clearTaskQuadrant(task: TaskNode): Promise<boolean> {
    return this.updateTaskLine(
      task,
      (line) => clearQuadrantInLine(line),
      t('恢复自动分类失败', 'Could not reset quadrant'),
    );
  }

  async setTaskTime(
    task: TaskNode,
    start: string | null,
    end: string | null,
    dueDate?: string,
  ): Promise<boolean> {
    const allowOvernight = Boolean(
      task.start && task.due && task.start < task.due,
    );
    if (start !== null) {
      const normalizedStart = normalizeTimeText(start);
      if (!normalizedStart) {
        new Notice(t('开始时间格式无效。', 'Invalid start time.'));
        return false;
      }
      if (end !== null) {
        const normalizedEnd = normalizeEndTimeText(end);
        const startMinutes = timeToMinutes(normalizedStart);
        const endMinutes = normalizedEnd === null ? null : timeToMinutes(normalizedEnd);
        if (
          normalizedEnd === null
          || startMinutes === null
          || endMinutes === null
          || (!allowOvernight && endMinutes <= startMinutes)
        ) {
          new Notice(t('结束时间需要晚于开始时间。', 'The end time must be after the start time.'));
          return false;
        }
      }
    }
    if (dueDate !== undefined && !isValidIsoDate(dueDate)) {
      new Notice(t('日期格式无效。', 'Invalid date.'));
      return false;
    }
    return this.updateTaskLine(
      task,
      (line) => {
        let next = setTimeInLine(line, start, end);
        if (next === null) return null;
        if (dueDate !== undefined) next = setDueDateInLine(next, dueDate);
        return next;
      },
      t('更新时间失败', 'Could not update time'),
    );
  }

  async setTaskDateRange(
    task: TaskNode,
    startDate: string | null,
    endDate: string | null,
  ): Promise<boolean> {
    if (startDate !== null && !isValidIsoDate(startDate)) {
      new Notice(t('日期格式无效。', 'Invalid date.'));
      return false;
    }
    if (endDate !== null && !isValidIsoDate(endDate)) {
      new Notice(t('日期格式无效。', 'Invalid date.'));
      return false;
    }
    if (endDate === null && startDate !== null) {
      new Notice(t('请同时填写开始和结束日期。', 'Enter both the start and end date.'));
      return false;
    }
    if (startDate !== null && endDate !== null && startDate > endDate) {
      new Notice(t('结束日期不能早于开始日期。', 'The end date cannot be earlier than the start date.'));
      return false;
    }
    return this.updateTaskLine(
      task,
      (line) => setDateRangeInLine(line, startDate, endDate),
      t('更新日期范围失败', 'Could not update the date range'),
    );
  }

  async setTaskSchedule(
    task: TaskNode,
    payload: DayPlanTimePayload,
  ): Promise<boolean> {
    const { startDate, endDate } = payload;
    if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
      new Notice(t('日期格式无效。', 'Invalid date.'));
      return false;
    }
    if (startDate > endDate) {
      new Notice(t('结束日期不能早于开始日期。', 'The end date cannot be earlier than the start date.'));
      return false;
    }
    const rawStart = payload.start?.trim() ?? '';
    const rawEnd = payload.end?.trim() ?? '';
    let startTime: string | null = null;
    let endTime: string | null = null;
    if (rawStart || rawEnd) {
      if (!rawStart) {
        new Notice(t('填写结束时间前，请先填写开始时间。', 'Enter a start time before the end time.'));
        return false;
      }
      startTime = normalizeTimeText(rawStart);
      if (!startTime) {
        new Notice(t('开始时间格式无效。', 'Invalid start time.'));
        return false;
      }
      endTime = rawEnd
        ? normalizeEndTimeText(rawEnd)
        : endTimeFor(startTime, this.settings.dayPlanDefaultMinutes);
      if (!endTime) {
        new Notice(t('结束时间格式无效。', 'Invalid end time.'));
        return false;
      }
      if (startDate === endDate) {
        const startMinutes = timeToMinutes(startTime);
        const endMinutes = timeToMinutes(endTime);
        if (
          startMinutes === null
          || endMinutes === null
          || endMinutes <= startMinutes
        ) {
          new Notice(t('同一天的结束时间需要晚于开始时间。', 'On the same day, the end time must be after the start time.'));
          return false;
        }
      }
    }

    const preservingDailyDate = task.source === 'daily'
      && !task.start
      && !task.due
      && startDate === endDate
      && startDate === task.dailyDate;
    const patch = {
      startDate: preservingDailyDate ? null : (startDate < endDate ? startDate : null),
      endDate: preservingDailyDate ? null : endDate,
      startTime,
      endTime,
    };

    if (
      task.source === 'daily'
      && task.dailyDate
      && task.dailyDate !== startDate
    ) {
      return this.moveDailyTask(task, startDate, patch);
    }
    return this.updateTaskLine(
      task,
      (line) => setScheduleInLine(line, patch),
      t('更新时间范围失败', 'Could not update the time range'),
    );
  }

  private async moveDailyTask(
    task: TaskNode,
    targetDate: string,
    patch: {
      startDate: string | null;
      endDate: string | null;
      startTime: string | null;
      endTime: string | null;
    },
  ): Promise<boolean> {
    const source = this.app.vault.getAbstractFileByPath(task.filePath);
    if (!(source instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return false;
    }
    const updatedFirst = setScheduleInLine(task.rawLine, patch);
    if (updatedFirst === null) {
      new Notice(t('更新时间范围失败，请检查输入。', 'Could not update the time range. Check the input.'));
      return false;
    }
    let originalBlock: string[] | null = null;
    try {
      await this.app.vault.process(source, (content) => {
        const extracted = extractTaskBlock(content, task.line, task.rawLine);
        if (!extracted) throw new Error('Task line changed or could not be found');
        originalBlock = extracted.block;
        return extracted.content;
      });
      if (!originalBlock) throw new Error('Task block was not extracted');
      const block = [updatedFirst, ...(originalBlock as string[]).slice(1)];
      const targetFile = await this.ensureDailyNote(targetDate);
      await this.app.vault.process(targetFile, (content) =>
        insertDailyTaskBlock(content, block));
      await this.store.rebuild();
      return true;
    } catch (error) {
      console.error('Task Loom: moving daily task failed', error);
      new Notice(t(
        '移动任务失败：任务所在行已变化，请刷新后重试。',
        'Could not move the task: the task line changed. Refresh and try again.',
      ));
      if (originalBlock) {
        try {
          await this.app.vault.process(source, (content) =>
            insertDailyTaskBlock(content, originalBlock as string[]));
        } catch (rollbackError) {
          console.error('Task Loom: rollback failed', rollbackError);
        }
      }
      void this.store.rebuild();
      return false;
    }
  }

  openTaskTimeModal(task: TaskNode, date?: string): void {
    const targetDate = date ?? task.dailyDate ?? task.due ?? task.start ?? todayIso();
    const rawStartDate = task.start ?? task.due ?? task.dailyDate ?? targetDate;
    const rawEndDate = task.due ?? task.start ?? task.dailyDate ?? targetDate;
    const startDate = rawStartDate <= rawEndDate ? rawStartDate : rawEndDate;
    const endDate = rawStartDate <= rawEndDate ? rawEndDate : rawStartDate;
    const start = task.timeStart ?? '';
    const end = task.timeEnd
      ?? (task.timeStart ? endTimeFor(task.timeStart, this.settings.dayPlanDefaultMinutes) : '');
    new DayPlanTaskModal(this.app, {
      mode: 'edit',
      initialStartDate: startDate,
      initialEndDate: endDate,
      taskTitle: stripTimePrefix(
        task.displayText,
        Boolean(task.start && task.due && task.start < task.due),
      ) || t('（未命名任务）', '(Untitled task)'),
      initialStart: start,
      initialEnd: end,
      defaultMinutes: this.settings.dayPlanDefaultMinutes,
      onSubmit: async (payload) => this.setTaskSchedule(task, payload),
      onClearTime: async () => this.setTaskTime(task, null, null),
      onClearDates: async () => this.setTaskDateRange(task, null, null),
      onDelete: () => this.confirmDeleteTask(task),
    }).open();
  }

  openDayPlanCreateModal(
    date: string,
    initialStart?: string,
    prefill?: { title?: string; end?: string },
  ): void {
    const fallback = defaultTimeRange(date, todayIso(), this.settings.dayPlanDefaultMinutes);
    const start = normalizeTimeText(initialStart ?? '') ?? fallback.start;
    const end = normalizeEndTimeText(prefill?.end ?? '')
      ?? endTimeFor(start, this.settings.dayPlanDefaultMinutes);
    new DayPlanTaskModal(this.app, {
      mode: 'create',
      initialStartDate: date,
      initialEndDate: date,
      initialTitle: prefill?.title ?? '',
      initialStart: start,
      initialEnd: end,
      defaultMinutes: this.settings.dayPlanDefaultMinutes,
      onSubmit: async ({ title, startDate, endDate, start: nextStart, end: nextEnd }) =>
        this.createDayPlanTask(
          startDate,
          title,
          nextStart ?? '',
          nextEnd ?? '',
          endDate,
        ),
    }).open();
  }

  async createDayPlanTask(
    date: string,
    title: string,
    start: string,
    end: string,
    endDate: string = date,
  ): Promise<boolean> {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      new Notice(t('请输入任务名称。', 'Enter a task title.'));
      return false;
    }
    if (!isValidIsoDate(date) || !isValidIsoDate(endDate)) {
      new Notice(t('日期格式无效。', 'Invalid date.'));
      return false;
    }
    if (date > endDate) {
      new Notice(t('结束日期不能早于开始日期。', 'The end date cannot be earlier than the start date.'));
      return false;
    }
    const normalizedStart = normalizeTimeText(start);
    const normalizedEnd = normalizeEndTimeText(end);
    const startMinutes = normalizedStart === null ? null : timeToMinutes(normalizedStart);
    const endMinutes = normalizedEnd === null ? null : timeToMinutes(normalizedEnd);
    const crossDay = date < endDate;
    if (
      normalizedStart === null
      || normalizedEnd === null
      || startMinutes === null
      || endMinutes === null
      || (!crossDay && endMinutes <= startMinutes)
    ) {
      new Notice(t('起止时间无效。', 'Invalid start or end time.'));
      return false;
    }
    try {
      const file = await this.ensureDailyNote(date);
      const token = formatTimeToken(normalizedStart, normalizedEnd);
      const markers = crossDay ? ` ${formatTaskSchedule(date, endDate)}` : '';
      await this.app.vault.process(file, (content) =>
        insertDailyTodoTask(content, `${token} ${cleanTitle}${markers}`));
      await this.store.rebuild();
      const rangeLabel = crossDay
        ? `${formatShortDate(date)} → ${formatShortDate(endDate)}`
        : formatShortDate(date);
      new Notice(
        t(
          `已安排「${cleanTitle}」到 ${rangeLabel} ${token}`,
          `Scheduled "${cleanTitle}" on ${rangeLabel} ${token}`,
        ),
      );
      return true;
    } catch (error) {
      console.error('Task Loom: day plan task creation failed', error);
      new Notice(t(
        '创建任务失败，请检查文件权限后重试。',
        'Could not create the task. Check file access and try again.',
      ));
      return false;
    }
  }

  async openDailyNote(date: string): Promise<void> {
    if (!isValidIsoDate(date)) return;
    try {
      const file = await this.ensureDailyNote(date);
      await this.openFileInMainArea(file.path);
    } catch (error) {
      console.error('Task Loom: open daily note failed', error);
      new Notice(t('打开日报失败。', 'Could not open the daily note.'));
    }
  }

  confirmDeleteTask(task: TaskNode): void {
    const all = taskMap(this.store.getTasks());
    const current = all.get(task.id) ?? task;
    const descendantCount = descendantTasks(current, all).length;
    new DeleteTaskModal(this.app, {
      task: current,
      descendantCount,
      onConfirm: () => this.deleteTask(current),
    }).open();
  }

  async deleteTask(task: TaskNode): Promise<boolean> {
    const file = this.app.vault.getAbstractFileByPath(task.filePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return false;
    }
    try {
      let changed = false;
      await this.app.vault.process(file, (content) => {
        const next = removeTaskBlock(content, task.line, task.rawLine);
        if (next === null) {
          throw new Error('Task line changed or could not be found');
        }
        changed = next !== content;
        return next;
      });
      if (changed) {
        await this.store.rebuild();
        const title = task.displayText || t('（未命名需求）', '(Untitled requirement)');
        new Notice(t(`已删除「${title}」`, `Deleted "${title}"`));
      }
      return true;
    } catch (error) {
      console.error('Task Loom: task deletion failed', error);
      new Notice(
        t(
          '删除失败：任务所在行已变化，请刷新后重试。',
          'Could not delete the task: the task line changed. Refresh and try again.',
        ),
      );
      void this.store.rebuild();
      return false;
    }
  }

  async setTasksDue(tasks: TaskNode[], date: string): Promise<boolean> {
    if (!isValidIsoDate(date)) {
      new Notice(t('日期格式无效。', 'Invalid date.'));
      return false;
    }
    const unique = new Map<string, TaskNode>();
    for (const task of tasks) unique.set(task.id, task);
    const byFile = new Map<string, TaskNode[]>();
    for (const task of unique.values()) {
      const entries = byFile.get(task.filePath) ?? [];
      entries.push(task);
      byFile.set(task.filePath, entries);
    }
    try {
      for (const [filePath, fileTasks] of byFile) {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) {
          new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
          return false;
        }
        await this.app.vault.process(file, (content) => {
          let next = content;
          for (const task of fileTasks) {
            const updated = rewriteLine(
              next,
              task.line,
              task.rawLine,
              (line) => setDueDateInLine(line, date),
            );
            if (updated === null) {
              throw new Error('Task line changed or could not be found');
            }
            next = updated;
          }
          return next;
        });
      }
      await this.store.rebuild();
      return true;
    } catch (error) {
      console.error('Task Loom: batch scheduling failed', error);
      new Notice(
        t(
          '安排任务失败：任务所在行已变化，请刷新后重试。',
          'Could not schedule the tasks. Refresh and try again.',
        ),
      );
      void this.store.rebuild();
      return false;
    }
  }

  async createScheduledTask(
    destination: CalendarCreateDestination,
    title: string,
    start: string,
    end: string,
  ): Promise<boolean> {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      new Notice(t('请输入任务名称。', 'Enter a task title.'));
      return false;
    }
    if (!isValidIsoDate(start) || !isValidIsoDate(end) || start > end) {
      new Notice(t('起止日期无效。', 'Invalid date range.'));
      return false;
    }
    try {
      if (destination.kind === 'daily') {
        const date = start;
        const file = await this.ensureDailyNote(date);
        await this.app.vault.process(file, (content) =>
          insertDailyScheduledTask(content, cleanTitle, start, end));
        await this.store.rebuild();
        new Notice(
          start === end
            ? t(
              `已创建「${cleanTitle}」到 ${date} 日报：${formatShortDate(end)}`,
              `Created "${cleanTitle}" in the ${date} daily note for ${formatShortDate(end)}`,
            )
            : t(
              `已创建「${cleanTitle}」到 ${date} 日报：${formatShortDate(start)} → ${formatShortDate(end)}`,
              `Created "${cleanTitle}" in the ${date} daily note for ${formatShortDate(start)} → ${formatShortDate(end)}`,
            ),
        );
        return true;
      }

      const project = destination.project;
      if (!project.homeNotePath) {
        new Notice(t('这个项目没有可写入的主页笔记。', 'This project has no home note to write to.'));
        return false;
      }
      const file = this.app.vault.getAbstractFileByPath(project.homeNotePath);
      if (!(file instanceof TFile)) {
        new Notice(t('找不到项目主页。', 'Project note not found.'));
        return false;
      }
      await this.app.vault.process(file, (content) =>
        insertProjectRequirement(content, cleanTitle, { start, end }));
      await this.store.rebuild();
      new Notice(
        start === end
          ? t(
            `已创建「${cleanTitle}」：${formatShortDate(end)}`,
            `Created "${cleanTitle}" for ${formatShortDate(end)}`,
          )
          : t(
            `已创建「${cleanTitle}」：${formatShortDate(start)} → ${formatShortDate(end)}`,
            `Created "${cleanTitle}" for ${formatShortDate(start)} → ${formatShortDate(end)}`,
          ),
      );
      return true;
    } catch (error) {
      console.error('Task Loom: calendar task creation failed', error);
      new Notice(t('创建任务失败，请检查文件权限后重试。', 'Could not create the task. Check file access and try again.'));
      return false;
    }
  }

  async moveTaskToBucket(task: TaskNode, bucket: BoardBucket): Promise<void> {
    if (bucket === 'done') {
      if (!task.checked) {
        await this.updateTaskLine(
          task,
          (line) => toggleCheckboxInLine(line, true),
          t('更新完成状态失败', 'Could not update completion'),
        );
      }
      return;
    }
    if (bucket === 'overdue') return;

    const targetDate = bucketDropDate(bucket, todayIso(), this.settings.thisWeekMode);
    if (targetDate === undefined) return;
    await this.updateTaskLine(
      task,
      (line) => {
        const dated = setDueDateInLine(line, targetDate);
        if (dated === null) return null;
        return toggleCheckboxInLine(dated, false);
      },
      t('移动任务失败', 'Could not move task'),
    );
  }

  async openTask(
    task: TaskNode,
    event?: MouseEvent,
    forceMode?: OpenFileMode,
  ): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(task.filePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return;
    }
    const mode = forceMode ?? this.settings.openMode;
    if (shouldOpenInDrawer(mode, event)) {
      const view = this.findTaskLoomView(event);
      if (view) {
        await view.openPreview({
          filePath: task.filePath,
          line: task.line,
          highlightText: task.displayText,
        });
        return;
      }
    }
    await this.openInNewTab(task.filePath, task.line);
  }

  async openProject(
    project: ProjectInfo,
    event?: MouseEvent,
    forceMode?: OpenFileMode,
  ): Promise<void> {
    if (!project.homeNotePath) {
      new Notice(t('这个项目没有同名主页或 index.md。', 'This project has no same-named note or index.md.'));
      return;
    }
    const file = this.app.vault.getAbstractFileByPath(project.homeNotePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到项目主页。', 'Project note not found.'));
      return;
    }
    const mode = forceMode ?? this.settings.openMode;
    if (shouldOpenInDrawer(mode, event)) {
      const view = this.findTaskLoomView(event);
      if (view) {
        await view.openPreview({ filePath: project.homeNotePath });
        return;
      }
    }
    await this.openInNewTab(project.homeNotePath);
  }

  async openInNewTab(filePath: string, line?: number): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return;
    }
    try {
      const leaf = this.app.workspace.getLeaf('tab');
      await leaf.openFile(file, { active: true });
      if (line !== undefined) leaf.setEphemeralState({ line, scroll: line });
    } catch (error) {
      console.error('Task Loom: open note failed', error);
      new Notice(t('打开笔记失败。', 'Could not open the note.'));
    }
  }

  openQuickCapture(): void {
    const config = resolveDailyNotesConfig(this.app, this.settings);
    new QuickCaptureModal(this.app, {
      projects: this.store.getProjects(),
      dailyFolder: config.folder,
      today: todayIso(),
      onSubmit: (payload) => this.capture(payload),
    }).open();
  }

  private async capture(payload: CapturePayload): Promise<boolean> {
    try {
      if (payload.destination === 'project') {
        const project = payload.project;
        if (!project?.homeNotePath) {
          new Notice(t('这个项目没有可写入的主页笔记。', 'This project has no home note to write to.'));
          return false;
        }
        const file = this.app.vault.getAbstractFileByPath(project.homeNotePath);
        if (!(file instanceof TFile)) {
          new Notice(t('找不到项目主页。', 'Project note not found.'));
          return false;
        }
        await this.app.vault.process(file, (content) =>
          insertProjectRequirement(content, payload.text));
        await this.store.rebuild();
        new Notice(t(
          `已加入「${project.name}」任务区。`,
          `Added to ${project.name}.`,
        ));
        return true;
      }

      const date = todayIso();
      const time = currentTimeLabel();
      const file = await this.ensureDailyNote(date);
      await this.app.vault.process(file, (content) => (
        payload.destination === 'thino'
          ? appendThinoMemo(content, {
            time,
            text: payload.text,
            asTask: payload.asTask,
          })
          : insertDailyTodoTask(content, payload.text)
      ));
      await this.store.rebuild();
      new Notice(
        payload.destination === 'thino'
          ? t(`已写入今日日报的 Thino 备忘录（${time}）。`, `Saved to today's Thino memo (${time}).`)
          : t('已写入今日日报的 #Todo 区域。', "Added to today's daily #Todo section."),
      );
      return true;
    } catch (error) {
      console.error('Task Loom: quick capture failed', error);
      new Notice(t('收集失败，请检查文件权限后重试。', 'Capture failed. Check file access and try again.'));
      return false;
    }
  }

  private async readTemplate(templatePath: string): Promise<string | null> {
    const path = templatePath.endsWith('.md') ? templatePath : `${templatePath}.md`;
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return null;
    try {
      return await this.app.vault.read(file);
    } catch (error) {
      console.error('Task Loom: failed to read daily template', error);
      return null;
    }
  }

  private async ensureDailyNote(date: string): Promise<TFile> {
    const time = currentTimeLabel();
    const config = resolveDailyNotesConfig(this.app, this.settings);
    const path = dailyNotePathFor(config.folder, date);
    let file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      if (config.folder && !this.app.vault.getAbstractFileByPath(config.folder)) {
        try {
          await this.app.vault.createFolder(config.folder);
        } catch (error) {
          if (!/exists/i.test(String(error))) throw error;
        }
      }
      const template = config.template ? await this.readTemplate(config.template) : null;
      const initial = template
        ? fillDailyTemplate(template, date, time)
        : defaultDailySkeleton(date);
      file = await this.app.vault.create(path, initial);
    }
    if (!(file instanceof TFile)) throw new Error('Daily note was not created');
    return file;
  }

  async openFileInMainArea(filePath: string, line?: number): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return;
    }
    try {
      const existing = this.app.workspace.getLeavesOfType('markdown').find((leaf) => {
        const view = leaf.view as unknown as { file?: TFile | null };
        return view.file?.path === filePath;
      });
      if (existing) {
        await this.app.workspace.revealLeaf(existing);
        if (line !== undefined) existing.setEphemeralState({ line, scroll: line });
        return;
      }
      const leaf = this.app.workspace.getLeaf('tab');
      await leaf.openFile(file, { active: true });
      if (line !== undefined) leaf.setEphemeralState({ line, scroll: line });
    } catch (error) {
      console.error('Task Loom: open note in main area failed', error);
      new Notice(t('打开笔记失败。', 'Could not open the note.'));
    }
  }

  private findTaskLoomView(event?: MouseEvent): TaskLoomView | null {
    const currentTarget = event?.currentTarget;
    if (currentTarget instanceof Element) {
      const host = currentTarget.closest('.task-loom-view');
      for (const view of this.views) {
        if (view.contentEl === host) return view;
      }
    }
    const active = this.app.workspace.getActiveViewOfType(TaskLoomView);
    if (active) return active;
    for (const view of this.views) return view;
    return null;
  }

  async updateSettings(patch: Partial<TaskLoomSettings>): Promise<void> {
    const next = { ...this.settings, ...patch };
    next.projectsFolder = next.projectsFolder.trim() || DEFAULT_PROJECTS_FOLDER;
    next.scanMode = next.scanMode === 'all-notes' ? 'all-notes' : 'project-home';
    next.excludedFolders = next.excludedFolders
      .map((folder) => folder.trim())
      .filter((folder) => folder.length > 0);
    next.thisWeekMode = normalizeThisWeekMode(next.thisWeekMode);
    next.boardLabels = normalizeBoardLabels(next.boardLabels);
    next.openMode = normalizeOpenFileMode(next.openMode);
    next.touchDrag = normalizeTouchDragSetting(next.touchDrag);
    next.dailyNotesFolder = next.dailyNotesFolder.trim();
    next.dailyNotesRange = normalizeDailyNotesRange(next.dailyNotesRange);
    next.calendarHideCompleted = next.calendarHideCompleted === true;
    const dayPlanActive = normalizeDayPlanActiveRange(
      next.dayPlanActiveStart,
      next.dayPlanActiveEnd,
      {
        start: this.settings.dayPlanActiveStart,
        end: this.settings.dayPlanActiveEnd,
      },
    );
    next.dayPlanActiveStart = dayPlanActive.start;
    next.dayPlanActiveEnd = dayPlanActive.end;
    next.dayPlanDefaultMinutes = normalizeDayPlanDefaultMinutes(next.dayPlanDefaultMinutes);
    next.quadrantUrgentDays = normalizeQuadrantUrgentDays(next.quadrantUrgentDays);
    next.quadrantMaxItems = normalizeQuadrantMaxItems(next.quadrantMaxItems);
    this.settings = next;
    await this.saveData(this.settings);
    await this.store.rebuild();
    this.refreshViews();
  }

  async resetSettings(): Promise<void> {
    this.settings = cloneDefaults();
    await this.saveData(this.settings);
    await this.store.rebuild();
    this.refreshViews();
  }

  private async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as (
      Partial<TaskLoomSettings> & { dayPlanStartHour?: unknown; dayPlanEndHour?: unknown }
    ) | null;
    const excluded = Array.isArray(saved?.excludedFolders)
      ? saved.excludedFolders.filter((item): item is string => typeof item === 'string')
      : [...DEFAULT_SETTINGS.excludedFolders];
    const hasActiveRange = typeof saved?.dayPlanActiveStart === 'string'
      || typeof saved?.dayPlanActiveEnd === 'string';
    const legacyActiveRange = hasActiveRange
      ? null
      : migrateLegacyDayPlanHours(saved?.dayPlanStartHour, saved?.dayPlanEndHour);
    const dayPlanActive = normalizeDayPlanActiveRange(
      hasActiveRange ? saved?.dayPlanActiveStart : legacyActiveRange?.start,
      hasActiveRange ? saved?.dayPlanActiveEnd : legacyActiveRange?.end,
    );
    this.settings = {
      projectsFolder: typeof saved?.projectsFolder === 'string' && saved.projectsFolder.trim()
        ? saved.projectsFolder
        : DEFAULT_PROJECTS_FOLDER,
      scanMode: saved?.scanMode === 'all-notes' ? 'all-notes' : 'project-home',
      excludedFolders: excluded,
      thisWeekMode: normalizeThisWeekMode(saved?.thisWeekMode),
      boardLabels: normalizeBoardLabels(saved?.boardLabels),
      openMode: normalizeOpenFileMode(saved?.openMode),
      touchDrag: normalizeTouchDragSetting(saved?.touchDrag),
      dailyNotesEnabled: saved?.dailyNotesEnabled !== false,
      dailyNotesFolder: typeof saved?.dailyNotesFolder === 'string'
        ? saved.dailyNotesFolder.trim()
        : '',
      dailyNotesRange: normalizeDailyNotesRange(saved?.dailyNotesRange),
      dailyNotesThino: saved?.dailyNotesThino !== false,
      dailyNotesLogseq: saved?.dailyNotesLogseq !== false,
      calendarHideCompleted: saved?.calendarHideCompleted === true,
      dayPlanActiveStart: dayPlanActive.start,
      dayPlanActiveEnd: dayPlanActive.end,
      dayPlanDefaultMinutes: normalizeDayPlanDefaultMinutes(saved?.dayPlanDefaultMinutes),
      quadrantUrgentDays: normalizeQuadrantUrgentDays(saved?.quadrantUrgentDays),
      quadrantMaxItems: normalizeQuadrantMaxItems(saved?.quadrantMaxItems),
    };
  }

  private refreshViews(): void {
    for (const view of this.views) view.requestRender();
    for (const view of this.dayViews) view.requestRender();
  }

  private async updateTaskLine(
    task: TaskNode,
    updater: (line: string) => string | null,
    failureLabel: string,
  ): Promise<boolean> {
    const file = this.app.vault.getAbstractFileByPath(task.filePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return false;
    }
    try {
      let changed = false;
      await this.app.vault.process(file, (content) => {
        const next = rewriteLine(content, task.line, task.rawLine, updater);
        if (next === null) {
          throw new Error('Task line changed or could not be found');
        }
        changed = next !== content;
        return next;
      });
      if (changed) await this.store.rebuild();
      return true;
    } catch (error) {
      console.error('Task Loom: task writeback failed', error);
      new Notice(
        `${failureLabel}：${t('任务所在行已变化，请刷新后重试。', 'The task line changed. Refresh and try again.')}`,
      );
      void this.store.rebuild();
      return false;
    }
  }
}
