import { setIcon } from 'obsidian';
import {
  buildCalendarRangeLayoutForRows,
  calendarCellIndexAtGridPoint,
  isMultiDayRangeTask,
  taskCoversDay,
} from '../calendar-range.ts';
import type { RangeResizeEdge } from '../calendar-range.ts';
import {
  buildCalendarWindow,
  CALENDAR_MODES,
  calendarDayPosition,
  calendarNavLabels,
  calendarWindowTitle,
  isDayColumnMode,
  normalizeCalendarMode,
  taskOverlapsDateRange,
} from '../calendar-mode.ts';
import type { CalendarWindow } from '../calendar-mode.ts';
import {
  diffDays,
  formatLongDate,
  formatShortDate,
  weekdayIndex,
  weekdayShortLabels,
} from '../dates.ts';
import { t } from '../i18n.ts';
import { isRequirement, taskMap } from '../parser.ts';
import type { TaskNode } from '../types.ts';
import { renderBacklog } from './backlog.ts';
import {
  accentClass,
  attachTaskContextMenu,
  canUseNativeDrag,
  createIconButton,
  createTaskChip,
  matchesProject,
  readDraggedTaskId,
  renderEmpty,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';
import { attachRangeResizeHandle } from './range-resize.ts';

export function renderCalendarView(host: HTMLElement, ctx: ViewRenderContext): void {
  const scoped = ctx.tasks.filter((task) => matchesProject(task, ctx.projectFilter));
  const byId = taskMap(scoped);
  const requirements = scoped.filter(isRequirement);

  const layout = host.createDiv({
    cls: `pl-calendar-layout${ctx.showBacklog ? '' : ' is-backlog-hidden'}`,
  });
  if (requirements.length === 0) {
    layout.addClass('is-empty');
    renderEmpty(
      layout,
      'calendar',
      t('暂无需求任务', 'No requirement tasks yet'),
      t(
        '在项目主页写顶格的 - [ ] 需求，再用 📅 日期把它放到日历里。',
        'Write top-level - [ ] requirements and schedule them with a 📅 date.',
      ),
    );
    return;
  }

  const mode = ctx.calendarMode;
  const window = buildCalendarWindow(mode, ctx.calendarAnchor, ctx.today);
  const dayColumns = isDayColumnMode(mode);
  if (dayColumns) layout.addClass('is-day-columns');

  // Calendar keeps completed tasks visible by default; its own "完成" switch in
  // the toolbar and the "日历中隐藏已完成任务" setting control the same option.
  const showCompletedInCalendar = !ctx.calendarHideCompleted;
  const visible = requirements.filter(
    (task) => showCompletedInCalendar || !task.checked,
  );
  const unscheduled = requirements.filter((task) => !task.due && !task.checked);

  const windowScheduled = visible.filter((task) =>
    taskOverlapsDateRange(task, window.focusStart, window.focusEnd),
  );
  const scheduledCount = windowScheduled.length;
  const doneCount = windowScheduled.filter((task) => task.checked).length;

  const selectedDate = resolveSelectedDate(window, ctx.selectedDate, ctx.today);
  const selectedTasks = visible
    .filter((task) => taskCoversDay(task, selectedDate))
    .sort(compareDayTasks);
  const selectedCollected = visible
    .filter(
      (task) => task.source === 'daily'
        && task.dailyDate === selectedDate
        && !taskCoversDay(task, selectedDate),
    )
    .sort(compareDayTasks);
  const selectedTotal = selectedTasks.length + selectedCollected.length;

  if (ctx.showBacklog) {
    renderBacklog(layout, unscheduled, ctx, {
      title: t('未排期', 'Unscheduled'),
      hint: canUseNativeDrag()
        ? t('拖到日期', 'Drag to a day')
        : ctx.touchDragEnabled
          ? t('长按拖到日期', 'Hold and drag to a day')
          : t('点日历安排', 'Tap the calendar icon'),
      emptyText: t('所有未完成需求都已排期。', 'Every open requirement has a date.'),
    });
  }

  const main = layout.createDiv({ cls: 'pl-calendar-main' });

  const toolbar = main.createDiv({ cls: 'pl-cal-toolbar' });
  const nav = toolbar.createDiv({ cls: 'pl-cal-nav' });
  const navLabels = calendarNavLabels(mode, ctx.chinese);
  createIconButton(
    nav,
    'chevron-left',
    navLabels.prev,
    () => ctx.shiftCalendar(-1),
    'pl-nav-btn',
  );
  nav.createEl('h3', {
    cls: 'pl-cal-month',
    text: calendarWindowTitle(window, ctx.chinese),
  });
  createIconButton(
    nav,
    'chevron-right',
    navLabels.next,
    () => ctx.shiftCalendar(1),
    'pl-nav-btn',
  );

  const modeSelect = toolbar.createEl('select', {
    cls: 'pl-cal-mode-select',
    attr: {
      'aria-label': t('日历视图', 'Calendar view'),
      title: t('切换日历视图', 'Switch calendar view'),
    },
  });
  for (const item of CALENDAR_MODES) {
    const option = modeSelect.createEl('option', {
      text: t(item.zh, item.en),
    });
    option.value = item.value;
    if (item.value === mode) option.selected = true;
  }
  modeSelect.value = mode;
  modeSelect.addEventListener('change', () => {
    ctx.setCalendarMode(normalizeCalendarMode(modeSelect.value));
  });

  const todayButton = toolbar.createEl('button', {
    cls: 'pl-ghost-btn',
    text: navLabels.today,
    attr: { type: 'button' },
  });
  todayButton.addEventListener('click', () => ctx.goCalendarToday());
  const newButton = toolbar.createEl('button', {
    cls: 'pl-ghost-btn pl-cal-new-btn',
    text: t('新建', 'New'),
    attr: {
      type: 'button',
      title: t(
        '新建任务（完整设置）；也可以直接在日历上拖选一天或多天创建任务',
        'Create a task with full options, or drag one or more days on the calendar',
      ),
    },
  });
  newButton.addEventListener('click', () => {
    ctx.actions.openCreateTask(selectedDate, selectedDate);
  });
  if (unscheduled.length > 0) {
    const addButton = toolbar.createEl('button', {
      cls: 'pl-ghost-btn pl-cal-add-btn',
      text: t(
        `安排到 ${formatShortDate(selectedDate)}`,
        `Schedule ${formatShortDate(selectedDate)}`,
      ),
      attr: {
        type: 'button',
        title: t(
          '从左侧未排期需求中选择任务，安排到选中日期',
          'Pick unscheduled requirements for the selected day',
        ),
      },
    });
    addButton.addEventListener('click', () => {
      ctx.actions.openSchedulePicker(selectedDate, unscheduled);
    });
  }
  if (!ctx.showBacklog) {
    const showBacklogButton = toolbar.createEl('button', {
      cls: 'pl-ghost-btn',
      text: t(`未排期 ${unscheduled.length}`, `Unscheduled ${unscheduled.length}`),
      attr: { type: 'button' },
    });
    showBacklogButton.addEventListener('click', () => ctx.toggleBacklog());
  }
  toolbar.createSpan({
    cls: 'pl-cal-drag-tip',
    text: dayColumns
      ? t('拖过日期列跨天新建', 'Drag across day columns to create a range')
      : t('拖选一天或多天新建任务', 'Drag one or more days to create a task'),
  });
  toolbar.createSpan({
    cls: 'pl-cal-summary',
    text: doneCount > 0
      ? t(`共 ${scheduledCount} 条 · ${doneCount} 已完成`, `${scheduledCount} total · ${doneCount} done`)
      : t(`${scheduledCount} 条已排期`, `${scheduledCount} scheduled`),
  });

  if (selectedTotal === 0 && unscheduled.length > 0) {
    const banner = main.createDiv({ cls: 'pl-cal-banner', attr: { role: 'status' } });
    const bannerIcon = banner.createSpan({ cls: 'pl-cal-banner-icon' });
    setIcon(bannerIcon, 'calendar-plus');
    const bannerText = banner.createDiv({ cls: 'pl-cal-banner-text' });
    bannerText.createDiv({
      cls: 'pl-cal-banner-title',
      text: scheduledCount === 0
        ? t('这段时间还没有排期任务', 'Nothing scheduled in this range')
        : t(
          `${formatLongDate(selectedDate, ctx.chinese)} 暂无排期`,
          `Nothing scheduled for ${formatLongDate(selectedDate, ctx.chinese)}`,
        ),
    });
    bannerText.createDiv({
      cls: 'pl-cal-banner-desc',
      text: t(
        `左侧 ${unscheduled.length} 条需求未排期：点任务右侧的日历图标选日期，或直接选任务安排到这一天。`,
        `${unscheduled.length} unscheduled requirements: use the calendar icon on a row, or schedule several to this day.`,
      ),
    });
    const bannerButton = banner.createEl('button', {
      cls: 'pl-cta-btn',
      text: t(`安排到 ${formatShortDate(selectedDate)}`, `Schedule ${formatShortDate(selectedDate)}`),
      attr: { type: 'button' },
    });
    bannerButton.addEventListener('click', () => {
      ctx.actions.openSchedulePicker(selectedDate, unscheduled);
    });
  }

  if (dayColumns) {
    renderDayColumns(main, ctx, window, visible, byId, selectedDate);
    return;
  }

  renderGridCalendar(main, ctx, window, visible, byId, selectedDate);
  renderAgenda(
    main,
    ctx,
    selectedDate,
    selectedTasks,
    selectedCollected,
    selectedTotal,
    unscheduled,
  );
}

function resolveSelectedDate(
  window: CalendarWindow,
  selected: string,
  today: string,
): string {
  if (selected >= window.focusStart && selected <= window.focusEnd) return selected;
  if (today >= window.focusStart && today <= window.focusEnd) return today;
  return window.focusStart;
}

function formatColumnDate(iso: string, chinese: boolean): string {
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  if (chinese) return `${month}月${day}日`;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${months[month - 1] ?? String(month)} ${day}`;
}

function appendInlineControls(
  host: HTMLElement,
  ctx: ViewRenderContext,
  draft: { start: string; end: string; title: string },
): void {
  const input = host.createEl('input', {
    cls: 'pl-cal-inline-input',
    attr: {
      type: 'text',
      placeholder: t('任务名…', 'Task name…'),
      'aria-label': t('任务名称', 'Task title'),
      autocomplete: 'off',
      spellcheck: 'false',
    },
  });
  input.value = draft.title;
  const submit = (): void => {
    ctx.submitInlineCreate(draft.start, draft.end, input.value);
  };
  input.addEventListener('input', () => ctx.updateInlineCreateTitle(input.value));
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      ctx.cancelInlineCreate();
    }
  });

  const scope = host.createSpan({
    cls: 'pl-cal-inline-scope',
    text: t('日常计划', 'Daily'),
  });
  scope.setAttr(
    'title',
    t('默认不关联项目，写入开始日期的日报', 'No project; saved to the start date daily note'),
  );

  const submitButton = host.createEl('button', {
    cls: 'pl-cal-inline-btn is-primary',
    attr: {
      type: 'button',
      title: t('创建任务（Enter）', 'Create task (Enter)'),
      'aria-label': t('创建任务', 'Create task'),
    },
  });
  setIcon(submitButton, 'check');
  submitButton.addEventListener('click', (event) => {
    event.stopPropagation();
    submit();
  });

  const editButton = host.createEl('button', {
    cls: 'pl-cal-inline-btn',
    attr: {
      type: 'button',
      title: t('编辑日期或关联项目', 'Edit dates or link a project'),
      'aria-label': t('编辑日期或关联项目', 'Edit dates or link a project'),
    },
  });
  setIcon(editButton, 'pencil');
  editButton.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.editInlineCreate(draft.start, draft.end, input.value);
  });

  const cancelButton = host.createEl('button', {
    cls: 'pl-cal-inline-btn',
    attr: {
      type: 'button',
      title: t('取消（Esc）', 'Cancel (Esc)'),
      'aria-label': t('取消', 'Cancel'),
    },
  });
  setIcon(cancelButton, 'x');
  cancelButton.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.cancelInlineCreate();
  });

  window.setTimeout(() => {
    if (!input.isConnected || input.getClientRects().length === 0) return;
    input.focus();
    const cursor = input.value.length;
    try {
      input.setSelectionRange(cursor, cursor);
    } catch {
      // Ignore selection errors in embedded views.
    }
  }, 0);
}

function renderGridCalendar(
  main: HTMLElement,
  ctx: ViewRenderContext,
  calWindow: CalendarWindow,
  visible: TaskNode[],
  byId: Map<string, TaskNode>,
  selectedDate: string,
): void {
  const cells = calWindow.cells;
  const rows = calWindow.rows;
  const columns = calWindow.columns;
  const scroll = main.createDiv({ cls: 'pl-cal-scroll' });
  const surface = scroll.createDiv({ cls: 'pl-cal-surface' });
  const weekdays = surface.createDiv({ cls: 'pl-cal-weekdays' });
  for (const label of weekdayShortLabels(ctx.chinese)) {
    weekdays.createDiv({ cls: 'pl-cal-weekday', text: label });
  }

  const grid = surface.createDiv({
    cls: 'pl-cal-grid',
    attr: {
      role: 'grid',
      'aria-label': calendarWindowTitle(calWindow, ctx.chinese),
      title: t(
        '按住鼠标拖选一天或多天，可快速新建任务',
        'Hold and drag across one or more days to create a task',
      ),
    },
  });
  grid.style.setProperty('--pl-cal-rows', String(rows));
  const rangeLayout = buildCalendarRangeLayoutForRows(visible, calWindow.rowDates);
  const cellEls = new Map<string, HTMLElement>();
  let suppressClick = false;
  let dragAnchor: string | null = null;
  let dragCurrent: string | null = null;
  let dragPointerId: number | null = null;
  let dragCrossedDay = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragHint: HTMLElement | null = null;

  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index];
    if (!cell) continue;
    const week = Math.floor(index / columns);
    const classes = ['pl-cal-day'];
    if (!cell.inMonth) classes.push('is-outside');
    if (cell.isToday) classes.push('is-today');
    if (cell.isWeekend) classes.push('is-weekend');
    if (cell.iso === selectedDate) classes.push('is-selected');
    const day = grid.createDiv({
      cls: classes.join(' '),
      attr: {
        'data-date': cell.iso,
        role: 'gridcell',
        'aria-selected': String(cell.iso === selectedDate),
        tabindex: cell.iso === selectedDate ? '0' : '-1',
      },
    });
    cellEls.set(cell.iso, day);
    const lanes = rangeLayout.lanesByWeek[week] ?? 0;
    if (lanes > 0) day.style.setProperty('--pl-cal-range-lanes', String(lanes));

    const dayHead = day.createDiv({ cls: 'pl-cal-day-head' });
    dayHead.createSpan({ cls: 'pl-cal-day-number', text: String(cell.day) });
    if (cell.day === 1) {
      const month = Number(cell.iso.slice(5, 7));
      dayHead.createSpan({
        cls: 'pl-cal-day-month',
        text: ctx.chinese ? `${month}月` : `${cell.iso.slice(5, 7)}`,
      });
    }
    const addDayButton = dayHead.createEl('button', {
      cls: 'pl-cal-day-add',
      attr: {
        type: 'button',
        title: t('新建当天任务', 'Create a task on this day'),
        'aria-label': t(
          `新建 ${formatShortDate(cell.iso)} 的任务`,
          `Create a task on ${formatShortDate(cell.iso)}`,
        ),
      },
    });
    setIcon(addDayButton, 'plus');
    addDayButton.addEventListener('click', (event) => {
      event.stopPropagation();
      ctx.startInlineCreate(cell.iso, cell.iso);
    });

    const dayTasks = visible
      .filter((task) => taskCoversDay(task, cell.iso) && !isMultiDayRangeTask(task))
      .sort(compareDayTasks);
    if (visible.some((task) => task.source === 'daily' && task.dailyDate === cell.iso)) {
      day.classList.add('is-has-daily');
    }
    const dots = day.createDiv({ cls: 'pl-cal-dots' });
    for (const task of dayTasks.slice(0, 3)) {
      dots.createSpan({ cls: `pl-cal-dot ${accentClass(task.project)}` });
    }
    if (dayTasks.length > 3) {
      dots.createSpan({
        cls: 'pl-cal-more-count',
        text: `+${dayTasks.length - 3}`,
      });
    }

    day.addEventListener('click', (event) => {
      if (suppressClick) return;
      if ((event.target as HTMLElement).closest('button')) return;
      ctx.selectDate(cell.iso);
    });
    day.addEventListener('keydown', (event) => {
      if (event.target !== day) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        ctx.selectDate(cell.iso);
      }
    });

    day.addEventListener('dragover', (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      day.classList.add('is-drop-target');
    });
    day.addEventListener('dragleave', (event) => {
      if (!day.contains(event.relatedTarget as Node | null)) {
        day.classList.remove('is-drop-target');
      }
    });
    day.addEventListener('drop', (event) => {
      event.preventDefault();
      day.classList.remove('is-drop-target');
      const id = readDraggedTaskId(event);
      const task = id ? byId.get(id) : undefined;
      if (task) ctx.actions.setDue(task, cell.iso);
    });

    const chipHost = day.createDiv({ cls: 'pl-cal-chips' });
    for (const task of dayTasks) {
      createTaskChip(chipHost, task, ctx, {
        hideDate: true,
        className: 'pl-cal-chip',
      });
    }
  }

  const rangeLayer = grid.createDiv({ cls: 'pl-cal-ranges' });
  let rangeClickSuppressUntil = 0;

  const attachRangeResize = (
    handle: HTMLElement,
    task: TaskNode,
    edge: RangeResizeEdge,
    bar: HTMLElement,
  ): void => {
    if (!task.start || !task.due) return;
    const originalStart = task.start;
    const originalEnd = task.due;
    const previewEls: HTMLElement[] = [];
    const clearPreview = (): void => {
      while (previewEls.length > 0) previewEls.pop()?.remove();
      for (const el of cellEls.values()) {
        el.classList.remove('is-resize-preview', 'is-resize-start', 'is-resize-end');
        const iso = el.dataset.date;
        const index = cells.findIndex((cell) => cell.iso === iso);
        const lanes = index >= 0
          ? (rangeLayout.lanesByWeek[Math.floor(index / columns)] ?? 0)
          : 0;
        if (lanes > 0) el.style.setProperty('--pl-cal-range-lanes', String(lanes));
        else el.style.removeProperty('--pl-cal-range-lanes');
      }
    };
    const renderPreview = (start: string, end: string): void => {
      clearPreview();
      const startIndex = cells.findIndex((cell) => cell.iso === start);
      const endIndex = cells.findIndex((cell) => cell.iso === end);
      for (const [iso, el] of cellEls) {
        if (iso < start || iso > end) continue;
        el.classList.add('is-resize-preview');
        if (iso === start) el.classList.add('is-resize-start');
        if (iso === end) el.classList.add('is-resize-end');
      }
      if (startIndex < 0 || endIndex < startIndex) return;
      const startWeek = Math.floor(startIndex / columns);
      const endWeek = Math.floor(endIndex / columns);
      for (let week = startWeek; week <= endWeek; week += 1) {
        const lanes = rangeLayout.lanesByWeek[week] ?? 0;
        const colStart = week === startWeek ? startIndex % columns : 0;
        const colEnd = week === endWeek ? endIndex % columns : columns - 1;
        const ghost = rangeLayer.createDiv({
          cls: 'pl-cal-range pl-cal-range-draft',
          text: `${formatShortDate(start)} → ${formatShortDate(end)}`,
        });
        ghost.style.gridRow = String(week + 1);
        ghost.style.gridColumn = `${colStart + 1} / ${colEnd + 2}`;
        ghost.style.setProperty('--pl-lane', String(lanes));
        previewEls.push(ghost);
        for (const [iso, el] of cellEls) {
          if (iso < start || iso > end) continue;
          const index = cells.findIndex((cell) => cell.iso === iso);
          if (Math.floor(index / columns) === week) {
            el.style.setProperty('--pl-cal-range-lanes', String(lanes + 1));
          }
        }
      }
    };
    attachRangeResizeHandle(handle, {
      edge,
      originalStart,
      originalEnd,
      resolveDate: (clientX, clientY) => {
        const index = calendarCellIndexAtGridPoint(
          clientX,
          clientY,
          grid.getBoundingClientRect(),
          columns,
          rows,
        );
        return index >= 0 ? (cells[index]?.iso ?? null) : null;
      },
      onPreview: (start, end) => {
        bar.classList.add('is-resize-origin');
        grid.classList.add('is-resizing-range');
        renderPreview(start, end);
      },
      onCleanup: () => {
        bar.classList.remove('is-resize-origin');
        grid.classList.remove('is-resizing-range');
        clearPreview();
      },
      onCommit: (start, end) => {
        rangeClickSuppressUntil = Date.now() + 400;
        ctx.actions.setDateRange(task, start, end);
      },
      onPress: () => {
        rangeClickSuppressUntil = Date.now() + 400;
      },
    });
  };

  for (const segment of rangeLayout.segments) {
    const task = segment.task;
    if (!task.start || !task.due) continue;
    const rangeTitle = `${task.displayText || t('（未命名需求）', '(Untitled requirement)')} · ${formatLongDate(task.start, ctx.chinese)} – ${formatLongDate(task.due, ctx.chinese)}`;
    const classes = [
      'pl-cal-range',
      accentClass(task.project),
    ];
    if (task.checked) classes.push('is-done');
    if (segment.continuesBefore) classes.push('is-continued-before');
    if (segment.continuesAfter) classes.push('is-continued-after');
    if (segment.colStart === 0) classes.push('is-week-start');
    if (segment.colEnd === columns - 1) classes.push('is-week-end');
    if (!segment.continuesBefore) classes.push('has-start-handle');
    if (!segment.continuesAfter) classes.push('has-end-handle');
    const bar = rangeLayer.createDiv({
      cls: classes.join(' '),
      attr: {
        title: rangeTitle,
        'data-task-id': task.id,
      },
    });
    attachTaskContextMenu(bar, task, ctx);
    bar.style.gridRow = String(segment.week + 1);
    bar.style.gridColumn = `${segment.colStart + 1} / ${segment.colEnd + 2}`;
    bar.style.setProperty('--pl-lane', String(segment.lane));
    const createResizeHandle = (edge: RangeResizeEdge): void => {
      const label = edge === 'start'
        ? t('拖动调整开始日期', 'Drag to change start date')
        : t('拖动调整结束日期', 'Drag to change end date');
      const handle = bar.createSpan({
        cls: `pl-range-handle pl-cal-range-handle is-${edge}`,
        attr: {
          'aria-label': label,
          title: label,
        },
      });
      attachRangeResize(handle, task, edge, bar);
    };
    if (!segment.continuesBefore) createResizeHandle('start');
    const rangeLabel = bar.createEl('button', {
      cls: 'pl-cal-range-label',
      text: task.displayText || t('（未命名需求）', '(Untitled requirement)'),
      attr: {
        type: 'button',
        title: rangeTitle,
        'aria-label': rangeTitle,
      },
    });
    rangeLabel.addEventListener('click', (event) => {
      event.stopPropagation();
      if (Date.now() < rangeClickSuppressUntil) return;
      ctx.actions.openDatePicker(task);
    });
    bar.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).closest('.pl-cal-range-more, .pl-cal-range-handle')) return;
      event.stopPropagation();
      if (Date.now() < rangeClickSuppressUntil) return;
      ctx.actions.openDatePicker(task);
    });
    createIconButton(
      bar,
      'ellipsis',
      t('更多操作', 'More actions'),
      (event) => ctx.actions.openMenu(event, task),
      'pl-cal-range-more',
    );
    if (!segment.continuesAfter) createResizeHandle('end');
  }

  const inlineEls: HTMLElement[] = [];
  const renderInlineCreate = (): void => {
    const draft = ctx.inlineCreate;
    if (!draft) return;
    const startIndex = cells.findIndex((cell) => cell.iso === draft.start);
    const endIndex = cells.findIndex((cell) => cell.iso === draft.end);
    if (startIndex < 0 || endIndex < startIndex) return;
    for (const [iso, el] of cellEls) {
      if (iso < draft.start || iso > draft.end) continue;
      el.classList.add('is-range-preview');
      if (iso === draft.start) el.classList.add('is-range-start');
      if (iso === draft.end) el.classList.add('is-range-end');
    }
    const startWeek = Math.floor(startIndex / columns);
    const endWeek = Math.floor(endIndex / columns);
    const isSingleDay = draft.start === draft.end;
    if (isSingleDay) {
      const week = startWeek;
      const lanes = rangeLayout.lanesByWeek[week] ?? 0;
      const col = startIndex % columns;
      const bar = rangeLayer.createDiv({
        cls: 'pl-cal-range pl-cal-range-inline is-single-day',
        attr: {
          title: t(
            `日常计划 · 不关联项目 · ${formatShortDate(draft.start)}`,
            `Daily plan · no project · ${formatShortDate(draft.start)}`,
          ),
        },
      });
      bar.style.gridRow = String(week + 1);
      bar.style.gridColumn = `${col + 1} / ${col + 2}`;
      bar.style.setProperty('--pl-lane', String(lanes));
      inlineEls.push(bar);
      appendInlineControls(bar, ctx, draft);
      return;
    }
    for (let week = startWeek; week <= endWeek; week += 1) {
      const lanes = rangeLayout.lanesByWeek[week] ?? 0;
      const colStart = week === startWeek ? startIndex % columns : 0;
      const colEnd = week === endWeek ? endIndex % columns : columns - 1;
      const isFirst = week === startWeek;
      const rangeLabel = `${formatShortDate(draft.start)} → ${formatShortDate(draft.end)}`;
      const bar = rangeLayer.createDiv({
        cls: isFirst
          ? 'pl-cal-range pl-cal-range-inline'
          : 'pl-cal-range pl-cal-range-inline is-continuation',
        attr: {
          title: isFirst
            ? t(
              `日常计划 · 不关联项目 · ${rangeLabel}`,
              `Daily plan · no project · ${rangeLabel}`,
            )
            : '',
        },
      });
      bar.style.gridRow = String(week + 1);
      bar.style.gridColumn = `${colStart + 1} / ${colEnd + 2}`;
      bar.style.setProperty('--pl-lane', String(lanes));
      inlineEls.push(bar);
      for (const [iso, el] of cellEls) {
        if (iso < draft.start || iso > draft.end) continue;
        const index = cells.findIndex((cell) => cell.iso === iso);
        if (Math.floor(index / columns) === week) {
          el.style.setProperty('--pl-cal-range-lanes', String(lanes + 1));
        }
      }
      if (!isFirst) continue;
      appendInlineControls(bar, ctx, draft);
    }
  };
  renderInlineCreate();

  const draftEls: HTMLElement[] = [];
  const clearRangePreview = (): void => {
    for (const el of cellEls.values()) {
      el.classList.remove('is-range-preview', 'is-range-start', 'is-range-end');
      const iso = el.dataset.date;
      const index = cells.findIndex((cell) => cell.iso === iso);
      const lanes = index >= 0 ? (rangeLayout.lanesByWeek[Math.floor(index / columns)] ?? 0) : 0;
      if (lanes > 0) el.style.setProperty('--pl-cal-range-lanes', String(lanes));
      else el.style.removeProperty('--pl-cal-range-lanes');
    }
    while (draftEls.length > 0) draftEls.pop()?.remove();
  };

  const updateDragPreview = (): void => {
    clearRangePreview();
    if (!dragAnchor || !dragCurrent) return;
    const start = dragAnchor <= dragCurrent ? dragAnchor : dragCurrent;
    const end = dragAnchor <= dragCurrent ? dragCurrent : dragAnchor;
    const startIndex = cells.findIndex((cell) => cell.iso === start);
    const endIndex = cells.findIndex((cell) => cell.iso === end);
    for (const [iso, el] of cellEls) {
      if (iso < start || iso > end) continue;
      el.classList.add('is-range-preview');
      if (iso === start) el.classList.add('is-range-start');
      if (iso === end) el.classList.add('is-range-end');
    }
    if (startIndex >= 0 && endIndex >= startIndex) {
      const startWeek = Math.floor(startIndex / columns);
      const endWeek = Math.floor(endIndex / columns);
      for (let week = startWeek; week <= endWeek; week += 1) {
        const lanes = rangeLayout.lanesByWeek[week] ?? 0;
        const colStart = week === startWeek ? startIndex % columns : 0;
        const colEnd = week === endWeek ? endIndex % columns : columns - 1;
        const draft = rangeLayer.createDiv({
          cls: 'pl-cal-range pl-cal-range-draft',
          text: start === end
            ? t('松开新建当天任务', 'Release to create a task')
            : t('＋ 新建跨天任务', '+ New multi-day task'),
        });
        draft.style.gridRow = String(week + 1);
        draft.style.gridColumn = `${colStart + 1} / ${colEnd + 2}`;
        draft.style.setProperty('--pl-lane', String(lanes));
        draftEls.push(draft);
        for (const [iso, el] of cellEls) {
          if (iso < start || iso > end) continue;
          const index = cells.findIndex((cell) => cell.iso === iso);
          if (Math.floor(index / columns) === week) {
            el.style.setProperty('--pl-cal-range-lanes', String(lanes + 1));
          }
        }
      }
    }
    if (!dragHint) dragHint = surface.createDiv({ cls: 'pl-cal-drag-hint' });
    const days = Math.abs(diffDays(start, end)) + 1;
    dragHint.textContent = start === end
      ? t('拖过多天新建跨天任务 · 松开新建当天任务', 'Drag across days for multi-day · release for one day')
      : t(
        `＋ 新建跨天任务 · ${formatShortDate(start)} → ${formatShortDate(end)} · ${days} 天`,
        `+ New multi-day task · ${formatShortDate(start)} → ${formatShortDate(end)} · ${days} days`,
      );
  };

  const cleanupDrag = (): void => {
    clearRangePreview();
    surface.classList.remove('is-range-selecting');
    dragHint?.remove();
    dragHint = null;
    dragAnchor = null;
    dragCurrent = null;
    dragPointerId = null;
    dragCrossedDay = false;
    dragMoved = false;
  };

  grid.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('button, .pl-chip, .pl-cal-range')) return;
    const cellEl = target.closest<HTMLElement>('.pl-cal-day');
    const iso = cellEl?.dataset.date;
    if (!iso) return;
    while (inlineEls.length > 0) inlineEls.pop()?.remove();
    for (const el of cellEls.values()) {
      el.classList.remove('is-range-preview', 'is-range-start', 'is-range-end');
    }
    dragAnchor = iso;
    dragCurrent = iso;
    dragPointerId = event.pointerId;
    dragCrossedDay = false;
    dragMoved = false;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    surface.classList.add('is-range-selecting');
    try {
      grid.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort across embedded Obsidian views.
    }
    updateDragPreview();
    event.preventDefault();
  });

  grid.addEventListener('pointermove', (event) => {
    if (dragPointerId !== event.pointerId || !dragAnchor) return;
    if (!dragMoved
      && Math.hypot(event.clientX - dragStartX, event.clientY - dragStartY) > 5) {
      dragMoved = true;
      updateDragPreview();
    }
    const target = grid.ownerDocument.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
    const cellEl = target?.closest<HTMLElement>('.pl-cal-day');
    const iso = cellEl?.dataset.date;
    if (!iso || iso === dragCurrent) return;
    dragCurrent = iso;
    if (iso !== dragAnchor) dragCrossedDay = true;
    updateDragPreview();
    event.preventDefault();
  });

  const finishDrag = (event: PointerEvent, cancelled: boolean): void => {
    if (dragPointerId !== event.pointerId) return;
    const anchor = dragAnchor;
    const current = dragCurrent;
    const crossed = dragCrossedDay || (anchor !== null && current !== null && anchor !== current);
    const moved = dragMoved;
    try {
      if (grid.hasPointerCapture(event.pointerId)) {
        grid.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore capture release errors on cancelled pointers.
    }
    cleanupDrag();
    if (cancelled || !anchor) return;
    suppressClick = true;
    window.setTimeout(() => {
      suppressClick = false;
    }, 0);
    if ((crossed || moved) && current) {
      const start = anchor <= current ? anchor : current;
      const end = anchor <= current ? current : anchor;
      ctx.startInlineCreate(start, end);
    } else if (ctx.registerCalendarDayClick(anchor)) {
      ctx.startInlineCreate(anchor, anchor);
    } else {
      ctx.selectDate(anchor);
    }
    event.preventDefault();
  };

  grid.addEventListener('pointerup', (event) => finishDrag(event, false));
  grid.addEventListener('pointercancel', (event) => finishDrag(event, true));

  scroll.scrollTop = ctx.calendarScrollTop;
  if (scroll.scrollHeight > scroll.clientHeight + 1) {
    if (ctx.calendarScrollTop > 0) {
      scroll.scrollTop = ctx.calendarScrollTop;
    } else {
      const todayEl = grid.querySelector<HTMLElement>('.pl-cal-day.is-today');
      if (todayEl) {
        const scrollRect = scroll.getBoundingClientRect();
        const cellRect = todayEl.getBoundingClientRect();
        const headHeight = weekdays.getBoundingClientRect().height;
        const visibleHeight = scroll.clientHeight - headHeight;
        const target = scroll.scrollTop
          + (cellRect.top - scrollRect.top)
          - headHeight
          - Math.max(8, (visibleHeight - cellRect.height) / 2);
        scroll.scrollTop = Math.max(0, target);
        ctx.setCalendarScrollTop(scroll.scrollTop);
      }
    }
  }
  scroll.addEventListener('scroll', () => {
    ctx.setCalendarScrollTop(scroll.scrollTop);
  });
}

function renderDayColumns(
  main: HTMLElement,
  ctx: ViewRenderContext,
  calWindow: CalendarWindow,
  visible: TaskNode[],
  byId: Map<string, TaskNode>,
  selectedDate: string,
): void {
  if (ctx.inlineCreate) {
    const draft = ctx.inlineCreate;
    const composer = main.createDiv({
      cls: 'pl-cal-quick-add pl-cal-col-composer',
      attr: { role: 'group', 'aria-label': t('新建任务', 'Create task') },
    });
    composer.createSpan({
      cls: 'pl-cal-col-composer-date',
      text: draft.start === draft.end
        ? formatLongDate(draft.start, ctx.chinese)
        : `${formatLongDate(draft.start, ctx.chinese)} → ${formatLongDate(draft.end, ctx.chinese)}`,
    });
    appendInlineControls(composer, ctx, draft);
  }

  const scroll = main.createDiv({ cls: 'pl-cal-daycols-scroll' });
  const grid = scroll.createDiv({
    cls: 'pl-cal-daycols',
    attr: {
      role: 'grid',
      'aria-label': calendarWindowTitle(calWindow, ctx.chinese),
    },
  });
  grid.style.setProperty('--pl-cal-cols', String(calWindow.columns));

  const columnEls = new Map<string, HTMLElement>();
  let suppressClick = false;
  let dragAnchor: string | null = null;
  let dragCurrent: string | null = null;
  let dragPointerId: number | null = null;
  let dragCrossed = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;

  const clearDragPreview = (): void => {
    for (const el of columnEls.values()) {
      el.classList.remove('is-range-preview', 'is-range-start', 'is-range-end');
    }
  };
  const updateDragPreview = (): void => {
    clearDragPreview();
    if (!dragAnchor || !dragCurrent) return;
    const start = dragAnchor <= dragCurrent ? dragAnchor : dragCurrent;
    const end = dragAnchor <= dragCurrent ? dragCurrent : dragAnchor;
    for (const [iso, el] of columnEls) {
      if (iso < start || iso > end) continue;
      el.classList.add('is-range-preview');
      if (iso === start) el.classList.add('is-range-start');
      if (iso === end) el.classList.add('is-range-end');
    }
  };
  const cleanupDrag = (): void => {
    clearDragPreview();
    grid.classList.remove('is-range-selecting');
    dragAnchor = null;
    dragCurrent = null;
    dragPointerId = null;
    dragCrossed = false;
    dragMoved = false;
  };

  for (const cell of calWindow.cells) {
    const iso = cell.iso;
    const classes = ['pl-cal-col'];
    if (cell.isToday) classes.push('is-today');
    if (cell.isWeekend) classes.push('is-weekend');
    if (iso === selectedDate) classes.push('is-selected');
    const col = grid.createDiv({
      cls: classes.join(' '),
      attr: {
        'data-date': iso,
        role: 'gridcell',
        'aria-selected': String(iso === selectedDate),
      },
    });
    columnEls.set(iso, col);

    const head = col.createDiv({
      cls: 'pl-cal-col-head',
      attr: {
        role: 'button',
        tabindex: '0',
        title: t('点击选中，双击新建当天任务', 'Click to select, double-click to create a task'),
        'aria-label': `${formatLongDate(iso, ctx.chinese)} · ${t('选中日期', 'Select day')}`,
      },
    });
    head.createSpan({
      cls: 'pl-cal-col-weekday',
      text: cell.isToday
        ? t('今天', 'Today')
        : (() => {
          const weekday = weekdayShortLabels(ctx.chinese)[weekdayIndex(iso)] ?? '';
          return ctx.chinese ? `周${weekday}` : weekday;
        })(),
    });
    head.createSpan({
      cls: 'pl-cal-col-date',
      text: formatColumnDate(iso, ctx.chinese),
    });

    const dayTasks = visible
      .filter((task) => taskCoversDay(task, iso))
      .sort(compareDayTasks);
    const collected = visible
      .filter(
        (task) => task.source === 'daily'
          && task.dailyDate === iso
          && !taskCoversDay(task, iso),
      )
      .sort(compareDayTasks);
    const totalCount = dayTasks.length + collected.length;
    if (totalCount > 0) {
      head.createSpan({ cls: 'pl-cal-col-count', text: String(totalCount) });
    }
    const addButton = head.createEl('button', {
      cls: 'pl-cal-col-add',
      attr: {
        type: 'button',
        title: t('新建当天任务', 'Create a task on this day'),
        'aria-label': t(
          `新建 ${formatShortDate(iso)} 的任务`,
          `Create a task on ${formatShortDate(iso)}`,
        ),
      },
    });
    setIcon(addButton, 'plus');
    addButton.addEventListener('click', (event) => {
      event.stopPropagation();
      ctx.startInlineCreate(iso, iso);
    });

    const selectOrCreate = (): void => {
      if (ctx.registerCalendarDayClick(iso)) {
        ctx.startInlineCreate(iso, iso);
      } else {
        ctx.selectDate(iso);
      }
    };
    head.addEventListener('click', (event) => {
      if (suppressClick) return;
      if ((event.target as HTMLElement).closest('button')) return;
      selectOrCreate();
    });
    head.addEventListener('keydown', (event) => {
      if (event.target !== head) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectOrCreate();
      }
    });

    const body = col.createDiv({ cls: 'pl-cal-col-body' });
    if (totalCount === 0) {
      body.createDiv({
        cls: 'pl-cal-col-empty',
        text: t('暂无排期', 'Nothing scheduled'),
      });
    }
    for (const task of dayTasks) {
      const chip = createTaskChip(body, task, ctx, {
        hideDate: true,
        className: 'pl-cal-col-chip',
      });
      const position = calendarDayPosition(task, iso);
      if (position) {
        const badge = chip.createSpan({
          cls: 'pl-cal-col-range',
          text: `${position.index}/${position.total}`,
          attr: {
            title: t(
              `跨天任务第 ${position.index} 天，共 ${position.total} 天`,
              `Day ${position.index} of ${position.total} in a multi-day task`,
            ),
          },
        });
        const more = chip.querySelector('.pl-chip-more');
        if (more) chip.insertBefore(badge, more);
      }
    }
    if (collected.length > 0) {
      body.createDiv({
        cls: 'pl-cal-col-collected',
        text: t('日报 / Thino', 'Daily / Thino'),
      });
      for (const task of collected) {
        createTaskChip(body, task, ctx, {
          hideDate: true,
          className: 'pl-cal-col-chip is-collected',
        });
      }
    }

    body.addEventListener('click', (event) => {
      if (suppressClick) return;
      const target = event.target as HTMLElement;
      if (target.closest('button, .pl-chip, .pl-cal-col-collected')) return;
      selectOrCreate();
    });

    col.addEventListener('dragover', (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      col.classList.add('is-drop-target');
    });
    col.addEventListener('dragleave', (event) => {
      if (!col.contains(event.relatedTarget as Node | null)) {
        col.classList.remove('is-drop-target');
      }
    });
    col.addEventListener('drop', (event) => {
      event.preventDefault();
      col.classList.remove('is-drop-target');
      const id = readDraggedTaskId(event);
      const task = id ? byId.get(id) : undefined;
      if (task) ctx.actions.setDue(task, iso);
    });
  }

  grid.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('button, .pl-chip, input, textarea, select')) return;
    const colEl = target.closest<HTMLElement>('.pl-cal-col');
    const iso = colEl?.dataset.date;
    if (!iso) return;
    dragAnchor = iso;
    dragCurrent = iso;
    dragPointerId = event.pointerId;
    dragCrossed = false;
    dragMoved = false;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    grid.classList.add('is-range-selecting');
    try {
      grid.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort across embedded Obsidian views.
    }
    updateDragPreview();
    event.preventDefault();
  });

  grid.addEventListener('pointermove', (event) => {
    if (dragPointerId !== event.pointerId || !dragAnchor) return;
    if (!dragMoved
      && Math.hypot(event.clientX - dragStartX, event.clientY - dragStartY) > 5) {
      dragMoved = true;
      updateDragPreview();
    }
    const target = grid.ownerDocument.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null;
    const colEl = target?.closest<HTMLElement>('.pl-cal-col');
    const iso = colEl?.dataset.date;
    if (!iso || iso === dragCurrent) return;
    dragCurrent = iso;
    if (iso !== dragAnchor) dragCrossed = true;
    updateDragPreview();
    event.preventDefault();
  });

  const finishDrag = (event: PointerEvent, cancelled: boolean): void => {
    if (dragPointerId !== event.pointerId) return;
    const anchor = dragAnchor;
    const current = dragCurrent;
    const crossed = dragCrossed || (anchor !== null && current !== null && anchor !== current);
    const moved = dragMoved;
    try {
      if (grid.hasPointerCapture(event.pointerId)) {
        grid.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore capture release errors on cancelled pointers.
    }
    cleanupDrag();
    if (cancelled || !anchor) return;
    suppressClick = true;
    window.setTimeout(() => {
      suppressClick = false;
    }, 0);
    if ((crossed || moved) && current) {
      const start = anchor <= current ? anchor : current;
      const end = anchor <= current ? current : anchor;
      ctx.startInlineCreate(start, end);
    } else if (ctx.registerCalendarDayClick(anchor)) {
      ctx.startInlineCreate(anchor, anchor);
    } else {
      ctx.selectDate(anchor);
    }
    event.preventDefault();
  };

  grid.addEventListener('pointerup', (event) => finishDrag(event, false));
  grid.addEventListener('pointercancel', (event) => finishDrag(event, true));

  scroll.scrollTop = ctx.calendarScrollTop;
  if (scroll.scrollTop === 0) {
    const focusEl = scroll.querySelector<HTMLElement>('.pl-cal-col.is-selected')
      ?? scroll.querySelector<HTMLElement>('.pl-cal-col.is-today');
    if (focusEl) {
      const scrollRect = scroll.getBoundingClientRect();
      const focusRect = focusEl.getBoundingClientRect();
      if (focusRect.top > scrollRect.top + 8) {
        scroll.scrollTop = Math.max(0, focusRect.top - scrollRect.top - 4);
      }
    }
    ctx.setCalendarScrollTop(scroll.scrollTop);
  }
  scroll.addEventListener('scroll', () => {
    ctx.setCalendarScrollTop(scroll.scrollTop);
  });
}

function renderAgenda(
  main: HTMLElement,
  ctx: ViewRenderContext,
  selectedDate: string,
  selectedTasks: TaskNode[],
  selectedCollected: TaskNode[],
  selectedTotal: number,
  unscheduled: TaskNode[],
): void {
  const agenda = main.createDiv({ cls: 'pl-cal-agenda' });
  const agendaHead = agenda.createDiv({ cls: 'pl-cal-agenda-head' });
  const agendaTitle = agendaHead.createDiv({ cls: 'pl-cal-agenda-title' });
  agendaTitle.createSpan({
    cls: 'pl-cal-agenda-date',
    text: formatLongDate(selectedDate, ctx.chinese),
  });
  agendaTitle.createSpan({
    cls: 'pl-cal-agenda-count',
    text: t(`${selectedTotal} 条`, `${selectedTotal}`),
  });
  if (selectedDate !== ctx.today) {
    const todayButton = agendaHead.createEl('button', {
      cls: 'pl-ghost-btn',
      text: t('今天', 'Today'),
      attr: { type: 'button' },
    });
    todayButton.addEventListener('click', () => ctx.selectDate(ctx.today));
  }
  const agendaNewButton = agendaHead.createEl('button', {
    cls: 'pl-ghost-btn pl-agenda-new',
    text: t('新建', 'New'),
    attr: {
      type: 'button',
      title: t(
        `新建 ${formatShortDate(selectedDate)} 的任务`,
        `Create a task on ${formatShortDate(selectedDate)}`,
      ),
    },
  });
  agendaNewButton.addEventListener('click', () => {
    ctx.startInlineCreate(selectedDate, selectedDate);
  });
  if (unscheduled.length > 0) {
    const agendaAdd = agendaHead.createEl('button', {
      cls: 'pl-ghost-btn pl-agenda-add',
      text: t('安排任务', 'Schedule'),
      attr: {
        type: 'button',
        title: t('选择未排期需求安排到这一天', 'Pick unscheduled requirements for this day'),
      },
    });
    agendaAdd.addEventListener('click', () => {
      ctx.actions.openSchedulePicker(selectedDate, unscheduled);
    });
  }
  if (ctx.inlineCreate && ctx.inlineCreate.start === ctx.inlineCreate.end) {
    const quickAdd = agenda.createDiv({
      cls: 'pl-cal-quick-add',
      attr: {
        role: 'group',
        'aria-label': t('新建当天任务', 'Create a task on this day'),
      },
    });
    appendInlineControls(quickAdd, ctx, ctx.inlineCreate);
  }
  const agendaList = agenda.createDiv({ cls: 'pl-cal-agenda-list' });
  if (selectedTotal === 0) {
    agendaList.createDiv({
      cls: 'pl-cal-agenda-empty',
      text: t(
        '这天暂无排期。点「安排任务」把未排期需求安排到这一天。',
        'Nothing scheduled. Use Schedule to place unscheduled requirements on this day.',
      ),
    });
  } else {
    for (const task of selectedTasks) {
      createTaskChip(agendaList, task, ctx, {
        hideDate: true,
        className: 'pl-agenda-chip',
      });
    }
    if (selectedCollected.length > 0) {
      const collectedHead = agendaList.createDiv({ cls: 'pl-cal-collected-head' });
      collectedHead.createSpan({
        text: t('当日日报与 Thino', 'Captured that day'),
      });
      collectedHead.createSpan({
        cls: 'pl-cal-collected-count',
        text: String(selectedCollected.length),
      });
      for (const task of selectedCollected) {
        createTaskChip(agendaList, task, ctx, {
          hideDate: true,
          className: 'pl-agenda-chip is-collected',
        });
      }
    }
  }
}

function compareDayTasks(a: TaskNode, b: TaskNode): number {
  const projectOrder = a.project.localeCompare(b.project, 'zh-CN');
  return projectOrder !== 0 ? projectOrder : a.line - b.line;
}
