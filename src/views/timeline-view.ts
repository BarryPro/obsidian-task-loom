import { setIcon } from 'obsidian';
import type { RangeResizeEdge } from '../calendar-range.ts';
import {
  diffDays,
  formatLongDate,
  formatRangeLabel,
  weekdayIndex,
  weekdayNarrowLabels,
} from '../dates.ts';
import { t } from '../i18n.ts';
import { isRequirement, taskMap, taskProgress } from '../parser.ts';
import { projectDisplayName } from '../types.ts';
import type { ProjectInfo, TaskNode } from '../types.ts';
import { renderBacklog } from './backlog.ts';
import {
  ALL_PROJECTS,
  accentClass,
  attachTaskContextMenu,
  canUseNativeDrag,
  createCheckButton,
  createIconButton,
  createProjectDot,
  makeDraggable,
  matchesProject,
  readDraggedTaskId,
  renderEmpty,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';
import { attachRangeResizeHandle } from './range-resize.ts';
import {
  overlapsWindow,
  taskDateRange,
  timelineDays,
} from './timeline-model.ts';

let timelineClickSuppressUntil = 0;

function compactDayLabel(iso: string): string {
  return `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
}

function weekRangeLabel(startIso: string, endIso: string): string {
  return `${compactDayLabel(startIso)} – ${compactDayLabel(endIso)}`;
}

function taskSortDate(task: TaskNode): string {
  return task.due ?? task.start ?? '9999-12-31';
}

export function renderTimelineView(host: HTMLElement, ctx: ViewRenderContext): void {
  const scoped = ctx.tasks.filter((task) => matchesProject(task, ctx.projectFilter));
  const byId = taskMap(scoped);
  const requirements = scoped.filter(isRequirement);

  if (requirements.length === 0) {
    const emptyHost = host.createDiv({ cls: 'pl-timeline-view' });
    renderEmpty(
      emptyHost,
      'calendar',
      t('暂无需求任务', 'No requirement tasks yet'),
      t(
        '在项目主页写顶格的 - [ ] 需求，并用 📅 或 ⏳ 排期。',
        'Write top-level - [ ] requirements and schedule them with 📅 or ⏳.',
      ),
    );
    return;
  }

  const visible = requirements.filter((task) => ctx.showCompleted || !task.checked);
  const scheduled = visible.filter((task) => task.due !== null || task.start !== null);
  const unscheduled = visible.filter(
    (task) => !task.checked && task.due === null && task.start === null,
  );

  const weeks = Math.max(1, Math.trunc(ctx.timelineWeeks));
  const days = timelineDays(ctx.today, ctx.timelineOffsetWeeks, weeks);
  const windowStart = days[0] ?? ctx.today;
  const windowEnd = days[days.length - 1] ?? ctx.today;
  const scheduledInWindow = scheduled.filter((task) =>
    overlapsWindow(task, windowStart, windowEnd),
  );
  const scheduledOutside = scheduled.length - scheduledInWindow.length;

  const container = host.createDiv({ cls: 'pl-timeline-view' });
  const toolbar = container.createDiv({ cls: 'pl-tl-toolbar' });
  const nav = toolbar.createDiv({ cls: 'pl-tl-nav' });
  createIconButton(
    nav,
    'chevron-left',
    t('上一周', 'Previous week'),
    () => ctx.setTimelineOffset(ctx.timelineOffsetWeeks - 1),
    'pl-nav-btn',
  );
  nav.createEl('h3', {
    cls: 'pl-tl-range',
    text: formatRangeLabel(windowStart, windowEnd, ctx.chinese),
  });
  createIconButton(
    nav,
    'chevron-right',
    t('下一周', 'Next week'),
    () => ctx.setTimelineOffset(ctx.timelineOffsetWeeks + 1),
    'pl-nav-btn',
  );
  const todayButton = toolbar.createEl('button', {
    cls: 'pl-ghost-btn',
    text: t('回到本周', 'This week'),
    attr: { type: 'button' },
  });
  todayButton.addEventListener('click', () => ctx.setTimelineOffset(0));

  if (scheduledOutside > 0) {
    toolbar.createSpan({
      cls: 'pl-tl-note',
      text: t(`窗口外 ${scheduledOutside} 条`, `${scheduledOutside} outside window`),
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

  const legend = toolbar.createDiv({ cls: 'pl-tl-legend' });
  const rangeLegend = legend.createSpan({ cls: 'pl-legend-item' });
  rangeLegend.createSpan({ cls: 'pl-legend-bar' });
  rangeLegend.createSpan({ text: t('起止区间', 'Date range') });
  const singleLegend = legend.createSpan({ cls: 'pl-legend-item' });
  singleLegend.createSpan({ cls: 'pl-legend-dot' });
  singleLegend.createSpan({ text: t('单日', 'Single day') });

  const layout = container.createDiv({
    cls: `pl-tl-layout${ctx.showBacklog ? '' : ' is-backlog-hidden'}`,
  });
  if (ctx.showBacklog) {
    renderBacklog(layout, unscheduled, ctx, {
      title: t('未排期', 'Unscheduled'),
      hint: canUseNativeDrag()
        ? t('拖到日期', 'Drag to a date')
        : ctx.touchDragEnabled
          ? t('长按拖到日期', 'Hold and drag to a date')
          : t('点日历安排', 'Tap the calendar icon'),
      emptyText: t('所有未完成需求都已排期。', 'Every open requirement has a date.'),
    });
  }

  const main = layout.createDiv({ cls: 'pl-tl-main' });
  const scroll = main.createDiv({ cls: 'pl-timeline-scroll' });
  const table = scroll.createDiv({ cls: 'pl-timeline-table' });
  table.style.setProperty('--pl-tl-days', String(days.length));
  table.style.setProperty('--pl-tl-weeks', String(weeks));
  renderTimelineHeader(table, days, ctx, weeks);

  const groups = groupScheduled(scheduledInWindow, ctx);
  if (groups.length === 0) {
    renderTimelineEmptyRow(table, days, byId, ctx, scheduledOutside);
  } else {
    for (const { project, tasks } of groups) {
      renderGroupRow(table, project, tasks.length, ctx.chinese);
      for (const task of tasks) {
        renderTimelineRow(table, task, days, byId, ctx);
      }
    }
    renderTimelineFiller(table, days, byId, ctx);
  }
}

function groupScheduled(
  scheduled: TaskNode[],
  ctx: ViewRenderContext,
): { project: ProjectInfo; tasks: TaskNode[] }[] {
  const byProject = new Map<string, TaskNode[]>();
  for (const task of scheduled) {
    const list = byProject.get(task.project) ?? [];
    list.push(task);
    byProject.set(task.project, list);
  }

  const groups: { project: ProjectInfo; tasks: TaskNode[] }[] = [];
  const visited = new Set<string>();
  for (const project of ctx.projects) {
    if (ctx.projectFilter !== ALL_PROJECTS && ctx.projectFilter !== project.name) continue;
    const tasks = byProject.get(project.name);
    if (!tasks || tasks.length === 0) continue;
    tasks.sort((a, b) => {
      if (a.checked !== b.checked) return a.checked ? 1 : -1;
      const dateOrder = taskSortDate(a).localeCompare(taskSortDate(b));
      return dateOrder !== 0 ? dateOrder : a.line - b.line;
    });
    groups.push({ project, tasks });
    visited.add(project.name);
  }
  for (const [name, tasks] of byProject) {
    if (visited.has(name)) continue;
    tasks.sort((a, b) => {
      if (a.checked !== b.checked) return a.checked ? 1 : -1;
      const dateOrder = taskSortDate(a).localeCompare(taskSortDate(b));
      return dateOrder !== 0 ? dateOrder : a.line - b.line;
    });
    groups.push({
      project: {
        name,
        path: tasks[0]?.projectPath ?? name,
        homeNotePath: null,
      },
      tasks,
    });
  }
  return groups;
}

function renderTimelineHeader(
  table: HTMLElement,
  days: string[],
  ctx: ViewRenderContext,
  weekCount: number,
): void {
  const head = table.createDiv({ cls: 'pl-tl-head' });
  head.createDiv({
    cls: 'pl-tl-name-head',
    text: t('项目 / 需求', 'Project / Requirement'),
  });
  const headGrid = head.createDiv({ cls: 'pl-tl-head-grid' });
  const weeks = headGrid.createDiv({ cls: 'pl-tl-weeks' });
  for (let week = 0; week < weekCount; week += 1) {
    const start = days[week * 7] ?? '';
    const end = days[week * 7 + 6] ?? '';
    const cell = weeks.createDiv({
      cls: 'pl-tl-week-label',
      text: weekRangeLabel(start, end),
    });
    if (ctx.today >= start && ctx.today <= end) cell.classList.add('is-current-week');
  }

  const dayRow = headGrid.createDiv({ cls: 'pl-tl-days-head' });
  const labels = weekdayNarrowLabels(ctx.chinese);
  for (const iso of days) {
    const classes = ['pl-tl-day-head'];
    if (iso === ctx.today) classes.push('is-today');
    if (weekdayIndex(iso) >= 5) classes.push('is-weekend');
    const cell = dayRow.createDiv({
      cls: classes.join(' '),
      attr: { 'data-date': iso },
    });
    cell.createSpan({ cls: 'pl-tl-dow', text: labels[weekdayIndex(iso)] ?? '' });
    cell.createSpan({ cls: 'pl-tl-dom', text: String(Number(iso.slice(8, 10))) });
  }
}

function renderGroupRow(
  table: HTMLElement,
  project: ProjectInfo,
  count: number,
  chinese: boolean,
): void {
  const row = table.createDiv({ cls: 'pl-tl-group-row' });
  const sticky = row.createDiv({ cls: 'pl-tl-group-sticky' });
  createProjectDot(sticky, project.name);
  sticky.createSpan({
    cls: 'pl-tl-group-name',
    text: projectDisplayName(project.name, chinese),
  });
  sticky.createSpan({
    cls: 'pl-tl-group-count',
    text: t(`${count} 条`, `${count}`),
  });
  row.createDiv({ cls: 'pl-tl-group-rest' });
}

function renderTimelineRow(
  table: HTMLElement,
  task: TaskNode,
  days: string[],
  byId: Map<string, TaskNode>,
  ctx: ViewRenderContext,
): void {
  const row = table.createDiv({
    cls: `pl-tl-row ${accentClass(task.project)} ${task.checked ? 'is-done' : ''}`.trim(),
    attr: { 'data-task-id': task.id },
  });
  makeDraggable(row, task, ctx);
  attachTaskContextMenu(row, task, ctx);
  const nameCell = row.createDiv({ cls: 'pl-tl-name' });
  createCheckButton(
    nameCell,
    task.checked,
    task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
    () => ctx.actions.toggleTask(task),
    'pl-check-sm',
  );
  const titleText = task.displayText || t('（未命名需求）', '(Untitled requirement)');
  const title = nameCell.createEl('button', {
    cls: 'pl-tl-task-title',
    text: titleText,
    attr: { type: 'button', title: titleText },
  });
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openTask(task, event);
  });

  const progress = taskProgress(task, byId);
  if (progress.total > 0) {
    nameCell.createSpan({
      cls: 'pl-tl-task-progress',
      text: `${progress.done}/${progress.total}`,
    });
  }
  createIconButton(
    nameCell,
    'ellipsis',
    t('更多操作', 'More actions'),
    (event) => ctx.actions.openMenu(event, task),
    'pl-tl-more',
  );

  const daysEl = row.createDiv({ cls: 'pl-tl-days' });
  for (const iso of days) {
    createDayCell(daysEl, iso, ctx, byId, true, task);
  }
  renderTimelineBar(daysEl, task, days, ctx);
}

function createDayCell(
  parent: HTMLElement,
  iso: string,
  ctx: ViewRenderContext,
  byId: Map<string, TaskNode>,
  withRowHeight = false,
  rowTask?: TaskNode,
): HTMLElement {
  const classes = ['pl-tl-day'];
  if (withRowHeight) classes.push('is-row-day');
  if (iso === ctx.today) classes.push('is-today');
  if (weekdayIndex(iso) >= 5) classes.push('is-weekend');
  const cell = parent.createDiv({
    cls: classes.join(' '),
    attr: { 'data-date': iso },
  });
  if (rowTask && (ctx.isCompactPane || !canUseNativeDrag())) {
    cell.addClass('is-row-target');
    cell.setAttr('title', t('改到这一天', 'Move to this day'));
    cell.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).closest('button')) return;
      if (rowTask.due !== iso) ctx.actions.setDue(rowTask, iso);
    });
  }
  cell.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    cell.classList.add('is-drop-target');
  });
  cell.addEventListener('dragleave', () => {
    cell.classList.remove('is-drop-target');
  });
  cell.addEventListener('drop', (event) => {
    event.preventDefault();
    cell.classList.remove('is-drop-target');
    const id = readDraggedTaskId(event);
    const dragged = id ? byId.get(id) : undefined;
    if (dragged) ctx.actions.setDue(dragged, iso);
  });
  return cell;
}

function renderTimelineEmptyRow(
  table: HTMLElement,
  days: string[],
  byId: Map<string, TaskNode>,
  ctx: ViewRenderContext,
  scheduledOutside: number,
): void {
  const row = table.createDiv({ cls: 'pl-tl-empty-row' });
  row.createDiv({
    cls: 'pl-tl-name pl-tl-empty-name',
    text: t('暂无排期', 'No dates'),
  });
  const daysEl = row.createDiv({ cls: 'pl-tl-days pl-tl-empty-days' });
  for (const iso of days) {
    createDayCell(daysEl, iso, ctx, byId);
  }
  const hint = row.createDiv({ cls: 'pl-tl-empty-hint' });
  const card = hint.createDiv({ cls: 'pl-tl-empty-card' });
  const icon = card.createDiv({ cls: 'pl-tl-empty-icon' });
  setIcon(icon, 'calendar');
  card.createDiv({
    cls: 'pl-tl-empty-title',
    text: scheduledOutside > 0
      ? t('这一屏还没有排期', 'Nothing scheduled in view')
      : t('把需求排进这一周', 'Plan this week'),
  });
  card.createDiv({
    cls: 'pl-tl-empty-desc',
    text: scheduledOutside > 0
      ? t(
        `另有 ${scheduledOutside} 条排在其他日期，可切换周查看。`,
        `${scheduledOutside} scheduled elsewhere — switch weeks to view.`,
      )
      : t(
        '把未排期需求拖到日期列，或点需求上的日历图标选日期。',
        'Drag an unscheduled requirement onto a day, or use the calendar icon on its row.',
      ),
  });
}

function renderTimelineFiller(
  table: HTMLElement,
  days: string[],
  byId: Map<string, TaskNode>,
  ctx: ViewRenderContext,
): void {
  const row = table.createDiv({ cls: 'pl-tl-fill-row' });
  row.createDiv({ cls: 'pl-tl-name pl-tl-fill-name' });
  const daysEl = row.createDiv({ cls: 'pl-tl-days pl-tl-fill-days' });
  for (const iso of days) {
    createDayCell(daysEl, iso, ctx, byId);
  }
}

function renderTimelineBar(
  daysEl: HTMLElement,
  task: TaskNode,
  days: string[],
  ctx: ViewRenderContext,
): void {
  const windowStart = days[0];
  if (!windowStart) return;
  const range = taskDateRange(task);
  if (!range) return;
  const startIndex = diffDays(windowStart, range.start);
  const endIndex = diffDays(windowStart, range.end);
  if (endIndex < 0 || startIndex > days.length - 1) return;

  const clippedStart = Math.max(0, startIndex);
  const clippedEnd = Math.min(days.length - 1, endIndex);
  if (clippedStart > clippedEnd) return;

  if (startIndex !== endIndex) {
    const rangeTitle = t(
      `${formatLongDate(range.start, true)} 至 ${formatLongDate(range.end, true)}`,
      `${formatLongDate(range.start, false)} – ${formatLongDate(range.end, false)}`,
    );
    const rangeAria = t(
      `起止日期：${formatLongDate(range.start, true)} 至 ${formatLongDate(range.end, true)}`,
      `Date range: ${formatLongDate(range.start, false)} – ${formatLongDate(range.end, false)}`,
    );
    const hasStartHandle = startIndex >= 0;
    const hasEndHandle = endIndex <= days.length - 1;
    const barClasses = ['pl-tl-bar'];
    if (task.checked) barClasses.push('is-done');
    if (hasStartHandle) barClasses.push('has-start-handle');
    if (hasEndHandle) barClasses.push('has-end-handle');
    const bar = daysEl.createEl('button', {
      cls: barClasses.join(' '),
      attr: {
        type: 'button',
        title: rangeTitle,
        'aria-label': rangeAria,
      },
    });
    bar.style.gridColumn = `${clippedStart + 1} / ${clippedEnd + 2}`;
    const labelEl = bar.createSpan({ cls: 'pl-tl-bar-label' });
    const originalVisibleDays = clippedEnd - clippedStart + 1;
    labelEl.textContent = originalVisibleDays >= 4
      ? `${compactDayLabel(range.start)} – ${compactDayLabel(range.end)}`
      : '';
    const createHandle = (edge: RangeResizeEdge): void => {
      const label = edge === 'start'
        ? t('拖动调整开始日期', 'Drag to change start date')
        : t('拖动调整结束日期', 'Drag to change end date');
      const handle = bar.createSpan({
        cls: `pl-range-handle pl-tl-range-handle is-${edge}`,
        attr: {
          'aria-label': label,
          title: label,
        },
      });
      attachRangeResizeHandle(handle, {
        edge,
        originalStart: range.start,
        originalEnd: range.end,
        resolveDate: (clientX) => {
          const rect = daysEl.getBoundingClientRect();
          if (rect.width <= 0) return null;
          const ratio = (clientX - rect.left) / rect.width;
          const index = Math.min(
            days.length - 1,
            Math.max(0, Math.floor(ratio * days.length)),
          );
          return days[index] ?? null;
        },
        onPreview: (start, end) => {
          const previewStart = Math.max(0, diffDays(windowStart, start));
          const previewEnd = Math.min(days.length - 1, diffDays(windowStart, end));
          bar.style.gridColumn = `${previewStart + 1} / ${previewEnd + 2}`;
          bar.setAttr(
            'title',
            t(
              `${formatLongDate(start, true)} 至 ${formatLongDate(end, true)}`,
              `${formatLongDate(start, false)} – ${formatLongDate(end, false)}`,
            ),
          );
          bar.setAttr(
            'aria-label',
            t(
              `起止日期：${formatLongDate(start, true)} 至 ${formatLongDate(end, true)}`,
              `Date range: ${formatLongDate(start, false)} – ${formatLongDate(end, false)}`,
            ),
          );
          labelEl.textContent = previewEnd - previewStart + 1 >= 4
            ? `${compactDayLabel(start)} – ${compactDayLabel(end)}`
            : '';
          bar.classList.add('is-resize-origin');
        },
        onCleanup: () => {
          bar.style.gridColumn = `${clippedStart + 1} / ${clippedEnd + 2}`;
          bar.setAttr('title', rangeTitle);
          bar.setAttr('aria-label', rangeAria);
          labelEl.textContent = originalVisibleDays >= 4
            ? `${compactDayLabel(range.start)} – ${compactDayLabel(range.end)}`
            : '';
          bar.classList.remove('is-resize-origin');
        },
        onCommit: (start, end) => {
          timelineClickSuppressUntil = Date.now() + 400;
          ctx.actions.setDateRange(task, start, end);
        },
        onPress: () => {
          timelineClickSuppressUntil = Date.now() + 400;
        },
      });
    };
    if (hasStartHandle) createHandle('start');
    if (hasEndHandle) createHandle('end');
    bar.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).closest('.pl-tl-range-handle')) return;
      event.stopPropagation();
      if (Date.now() < timelineClickSuppressUntil) return;
      ctx.actions.openDatePicker(task);
    });
    return;
  }

  const single = range.start;
  const index = diffDays(windowStart, single);
  if (index < 0 || index >= days.length) return;
  const isStartOnly = !task.due && Boolean(task.start);
  const label = formatLongDate(single, ctx.chinese);
  const marker = daysEl.createEl('button', {
    cls: `pl-tl-bar pl-tl-marker ${isStartOnly ? 'is-start' : ''} ${task.checked ? 'is-done' : ''}`.trim(),
    attr: {
      type: 'button',
      title: label,
      'aria-label': label,
    },
  });
  marker.style.gridColumn = `${index + 1} / ${index + 2}`;
  marker.addEventListener('click', (event) => {
    event.stopPropagation();
    if (Date.now() < timelineClickSuppressUntil) return;
    ctx.actions.openDatePicker(task);
  });
}
