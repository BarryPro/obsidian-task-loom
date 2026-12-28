import {
  addDays,
  diffDays,
  formatLongDate,
  startOfWeek,
  weekdayIndex,
  weekdayNarrowLabels,
} from '../dates.ts';
import { t } from '../i18n.ts';
import { isRequirement, taskMap, taskProgress } from '../parser.ts';
import type { ProjectInfo, TaskNode } from '../types.ts';
import {
  ALL_PROJECTS,
  accentClass,
  createCheckButton,
  createDateChip,
  createIconButton,
  createTaskChip,
  matchesProject,
  readDraggedTaskId,
  renderEmpty,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';

const DAY_COUNT = 28;

function weekRangeLabel(startIso: string, endIso: string): string {
  return `${startIso.slice(5)} – ${endIso.slice(5)}`;
}

function taskSortDate(task: TaskNode): string {
  return task.due ?? task.start ?? '9999-12-31';
}

export function renderTimelineView(host: HTMLElement, ctx: ViewRenderContext): void {
  const scoped = ctx.tasks.filter((task) => matchesProject(task, ctx.projectFilter));
  const byId = taskMap(scoped);
  const requirements = scoped.filter(isRequirement);

  if (requirements.length === 0) {
    renderEmpty(
      host,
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

  const windowStart = addDays(startOfWeek(ctx.today), ctx.timelineOffsetWeeks * 7);
  const days: string[] = [];
  for (let i = 0; i < DAY_COUNT; i += 1) days.push(addDays(windowStart, i));
  const windowEnd = days[days.length - 1] ?? ctx.today;

  const container = host.createDiv({ cls: 'pl-timeline-view' });
  const toolbar = container.createDiv({ cls: 'pl-tl-toolbar' });
  const nav = toolbar.createDiv({ cls: 'pl-cal-nav' });
  createIconButton(
    nav,
    'chevron-left',
    t('上一周', 'Previous week'),
    () => ctx.setTimelineOffset(ctx.timelineOffsetWeeks - 1),
    'pl-nav-btn',
  );
  nav.createEl('h3', {
    cls: 'pl-tl-range',
    text: weekRangeLabel(windowStart, windowEnd),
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
  const legend = toolbar.createDiv({ cls: 'pl-tl-legend' });
  legend.createSpan({ cls: 'pl-tl-legend-bar' });
  legend.createSpan({ text: t('起止区间', 'Date range') });
  legend.createSpan({ cls: 'pl-tl-legend-dot' });
  legend.createSpan({ text: t('单日', 'Single day') });

  if (scheduled.length > 0) {
    const scroll = container.createDiv({ cls: 'pl-timeline-scroll' });
    const table = scroll.createDiv({ cls: 'pl-timeline-table' });
    renderTimelineHeader(table, days, ctx);

    const groups = groupScheduled(scheduled, ctx);
    for (const { project, tasks } of groups) {
      const groupRow = table.createDiv({ cls: 'pl-tl-group-row' });
      groupRow.createSpan({ cls: `pl-project-dot ${accentClass(project.name)}` });
      groupRow.createSpan({ cls: 'pl-tl-group-name', text: project.name });
      groupRow.createSpan({
        cls: 'pl-tl-group-count',
        text: t(`${tasks.length} 条已排期`, `${tasks.length} scheduled`),
      });

      for (const task of tasks) {
        renderTimelineRow(table, task, days, byId, ctx);
      }
    }
  } else {
    container.createDiv({
      cls: 'pl-tl-empty-window',
      text: t(
        '当前 4 周窗口没有已排期需求。可从下方未排期托盘拖入日期列，或切换周查看。',
        'No scheduled requirements in this 4-week window. Drag one from the tray below or switch weeks.',
      ),
    });
  }

  renderTimelineTray(container, unscheduled, ctx);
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
): void {
  const head = table.createDiv({ cls: 'pl-tl-head' });
  head.createDiv({
    cls: 'pl-tl-name-head',
    text: t('项目 / 需求', 'Project / Requirement'),
  });
  const headGrid = head.createDiv({ cls: 'pl-tl-head-grid' });
  const weeks = headGrid.createDiv({ cls: 'pl-tl-weeks' });
  for (let week = 0; week < 4; week += 1) {
    const start = days[week * 7] ?? '';
    const end = days[week * 7 + 6] ?? '';
    const cell = weeks.createDiv({
      cls: 'pl-tl-week-label',
      text: weekRangeLabel(start, end),
    });
    if (ctx.today >= start && ctx.today <= end) cell.classList.add('is-current-week');
    if (week > 0) cell.classList.add('has-left-border');
  }

  const dayRow = headGrid.createDiv({ cls: 'pl-tl-days-head' });
  const labels = weekdayNarrowLabels(ctx.chinese);
  for (const iso of days) {
    const classes = ['pl-tl-day-head'];
    if (iso === ctx.today) classes.push('is-today');
    if (weekdayIndex(iso) >= 5) classes.push('is-weekend');
    const cell = dayRow.createDiv({ cls: classes.join(' ') });
    cell.createSpan({ cls: 'pl-tl-dow', text: labels[weekdayIndex(iso)] ?? '' });
    cell.createSpan({ cls: 'pl-tl-dom', text: String(Number(iso.slice(8, 10))) });
  }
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
    ctx.actions.openTask(task);
  });
  createDateChip(
    nameCell,
    task,
    ctx.today,
    ctx.chinese,
    () => ctx.actions.openDatePicker(task),
    true,
  );

  const progress = taskProgress(task, byId);
  if (progress.total > 0) {
    nameCell.createSpan({
      cls: 'pl-tl-task-progress',
      text: `${progress.done}/${progress.total}`,
    });
  }

  const daysEl = row.createDiv({ cls: 'pl-tl-days' });
  for (const iso of days) {
    const classes = ['pl-tl-day'];
    if (iso === ctx.today) classes.push('is-today');
    if (weekdayIndex(iso) >= 5) classes.push('is-weekend');
    const cell = daysEl.createDiv({
      cls: classes.join(' '),
      attr: { 'data-date': iso },
    });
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
  }

  renderTimelineBar(daysEl, task, days, ctx);
}

function renderTimelineBar(
  daysEl: HTMLElement,
  task: TaskNode,
  days: string[],
  ctx: ViewRenderContext,
): void {
  const windowStart = days[0];
  const windowEnd = days[days.length - 1];
  if (!windowStart || !windowEnd) return;
  const { start, due } = task;

  if (start && due && start <= due) {
    const startIndex = diffDays(windowStart, start);
    const endIndex = diffDays(windowStart, due);
    if (endIndex < 0 || startIndex > DAY_COUNT - 1) return;
    const clippedStart = Math.max(0, startIndex);
    const clippedEnd = Math.min(DAY_COUNT - 1, endIndex);
    if (clippedStart > clippedEnd) return;

    const bar = daysEl.createEl('button', {
      cls: `pl-tl-bar ${task.checked ? 'is-done' : ''}`.trim(),
      attr: {
        type: 'button',
        title: t(
          `${formatLongDate(start, true)} 至 ${formatLongDate(due, true)}`,
          `${formatLongDate(start, false)} – ${formatLongDate(due, false)}`,
        ),
        'aria-label': t('修改起止日期', 'Edit date range'),
      },
    });
    bar.style.gridColumn = `${clippedStart + 1} / ${clippedEnd + 2}`;
    bar.addEventListener('click', (event) => {
      event.stopPropagation();
      ctx.actions.openDatePicker(task);
    });
    return;
  }

  const single = due ?? start;
  if (!single) return;
  const index = diffDays(windowStart, single);
  if (index < 0 || index >= DAY_COUNT) return;
  const isStartOnly = !due && Boolean(start);
  const marker = daysEl.createEl('button', {
    cls: `pl-tl-bar pl-tl-marker ${isStartOnly ? 'is-start' : ''} ${task.checked ? 'is-done' : ''}`.trim(),
    text: '●',
    attr: {
      type: 'button',
      title: formatLongDate(single, ctx.chinese),
      'aria-label': formatLongDate(single, ctx.chinese),
    },
  });
  marker.style.gridColumn = `${index + 1} / ${index + 2}`;
  marker.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openDatePicker(task);
  });
}

function renderTimelineTray(
  parent: HTMLElement,
  unscheduled: TaskNode[],
  ctx: ViewRenderContext,
): void {
  const tray = parent.createDiv({ cls: 'pl-tray pl-tl-tray' });
  const head = tray.createDiv({ cls: 'pl-tray-head' });
  head.createSpan({ cls: 'pl-tray-title', text: t('未排期需求', 'Unscheduled requirements') });
  head.createSpan({ cls: 'pl-tray-count', text: String(unscheduled.length) });
  const list = tray.createDiv({ cls: 'pl-tray-list pl-tray-list-horizontal' });
  if (unscheduled.length === 0) {
    list.createDiv({
      cls: 'pl-tray-empty',
      text: t('没有未排期需求。', 'No unscheduled requirements.'),
    });
    return;
  }
  for (const task of unscheduled) {
    createTaskChip(list, task, ctx, { className: 'pl-tray-chip' });
  }
}
