import { t } from '../i18n.ts';
import {
  buildPeriodSummary,
  completionDate,
  formatMonthLabel,
  formatPeriodLabel,
  monthOverlapCount,
  monthSpanForTask,
  overlapsPeriod,
  shiftYearAnchor,
  taskDateRange,
  yearScopeRange,
} from '../period.ts';
import type { PeriodRange, YearScope } from '../period.ts';
import { isRequirement } from '../parser.ts';
import { formatShortDate } from '../dates.ts';
import { projectDisplayName } from '../types.ts';
import type { TaskNode } from '../types.ts';
import {
  ALL_PROJECTS,
  attachTaskContextMenu,
  createCheckButton,
  createIconButton,
  createProjectDot,
  renderEmpty,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';
import {
  createPeriodDateButton,
  periodScopedTasks,
  renderPeriodSummary,
  renderReviewPanel,
  renderUnscheduledPanel,
  taskRangeLabel,
} from './period-shared.ts';

const SCOPES: { value: YearScope; zh: string; en: string }[] = [
  { value: 'h1', zh: '上半年', en: 'H1' },
  { value: 'full', zh: '全年', en: 'Full year' },
  { value: 'h2', zh: '下半年', en: 'H2' },
];

function compactDate(iso: string): string {
  return `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
}

function orderProjects(ctx: ViewRenderContext, tasks: TaskNode[]): { name: string; tasks: TaskNode[] }[] {
  const byProject = new Map<string, TaskNode[]>();
  for (const task of tasks) {
    const list = byProject.get(task.project) ?? [];
    list.push(task);
    byProject.set(task.project, list);
  }
  const ordered: { name: string; tasks: TaskNode[] }[] = [];
  for (const project of ctx.projects) {
    const projectTasks = byProject.get(project.name);
    if (projectTasks) ordered.push({ name: project.name, tasks: projectTasks });
  }
  for (const [name, projectTasks] of byProject) {
    if (!ordered.some((entry) => entry.name === name)) {
      ordered.push({ name, tasks: projectTasks });
    }
  }
  for (const entry of ordered) {
    entry.tasks.sort((a, b) => {
      const aRange = taskDateRange(a);
      const bRange = taskDateRange(b);
      const aKey = aRange ? `${aRange.start}|${aRange.end}` : '9999-12-31';
      const bKey = bRange ? `${bRange.start}|${bRange.end}` : '9999-12-31';
      return aKey.localeCompare(bKey) || a.line - b.line;
    });
  }
  return ordered;
}

export function renderYearView(host: HTMLElement, ctx: ViewRenderContext): void {
  const root = host.createDiv({ cls: 'pl-period-view pl-year-view' });
  const range = yearScopeRange(ctx.yearAnchor, ctx.yearScope);
  const scoped = periodScopedTasks(ctx);
  const summary = buildPeriodSummary(scoped, range, ctx.today);

  const toolbar = root.createDiv({ cls: 'pl-period-toolbar pl-year-toolbar' });
  const nav = toolbar.createDiv({ cls: 'pl-period-nav' });
  createIconButton(
    nav,
    'chevron-left',
    t('上一年', 'Previous year'),
    () => ctx.setYearAnchor(shiftYearAnchor(ctx.yearAnchor, -1)),
    'pl-nav-btn',
  );
  nav.createEl('h2', {
    cls: 'pl-period-title',
    text: formatPeriodLabel(range, ctx.chinese),
  });
  createIconButton(
    nav,
    'chevron-right',
    t('下一年', 'Next year'),
    () => ctx.setYearAnchor(shiftYearAnchor(ctx.yearAnchor, 1)),
    'pl-nav-btn',
  );
  const todayButton = toolbar.createEl('button', {
    cls: 'pl-ghost-btn',
    text: t('今年', 'This year'),
    attr: { type: 'button' },
  });
  todayButton.addEventListener('click', () => ctx.setYearAnchor(ctx.today));

  const scopeSwitch = toolbar.createDiv({
    cls: 'pl-period-scope',
    attr: { role: 'group', 'aria-label': t('回顾范围', 'Review range') },
  });
  for (const scope of SCOPES) {
    const active = ctx.yearScope === scope.value;
    const button = scopeSwitch.createEl('button', {
      cls: `pl-period-scope-btn${active ? ' is-active' : ''}`,
      text: t(scope.zh, scope.en),
      attr: {
        type: 'button',
        'aria-pressed': String(active),
        'data-year-scope': scope.value,
      },
    });
    button.addEventListener('click', () => {
      if (ctx.yearScope === scope.value) return;
      ctx.setYearScope(scope.value);
    });
  }

  toolbar.createSpan({
    cls: 'pl-period-count',
    text: t(
      `${summary.done.length + summary.open.length} 条周期内任务`,
      `${summary.done.length + summary.open.length} in period`,
    ),
  });

  renderPeriodSummary(root, summary, ctx);

  const requirements = scoped.filter(isRequirement);
  const openInPeriod = requirements.filter(
    (task) => !task.checked && overlapsPeriod(range, task),
  );
  const doneInPeriod = ctx.showCompleted ? summary.done : [];
  const timelineTasks = new Map<string, TaskNode>();
  for (const task of [...openInPeriod, ...doneInPeriod]) {
    if (monthSpanForTask(range, task)) timelineTasks.set(task.id, task);
  }
  const placeable = [...timelineTasks.values()];

  if (placeable.length === 0) {
    const emptyHost = root.createDiv({ cls: 'pl-year-empty-wrap' });
    renderEmpty(
      emptyHost,
      'calendar-range',
      t('这个时间段暂无排期任务', 'Nothing scheduled in this period'),
      t(
        '给需求加上 📅 或 ⏳ 日期后，会按月份出现在年度时间线里。',
        'Add a 📅 or ⏳ date to a requirement to place it on the year timeline.',
      ),
    );
  } else if (ctx.isCompactPane) {
    renderYearMonths(root, range, placeable, ctx);
  } else {
    renderYearGrid(root, range, placeable, ctx);
  }

  renderUnscheduledPanel(root, summary.unscheduled, ctx);
  const reviewTitle = range.scope === 'half'
    ? (range.half === 1
      ? t('上半年回顾', 'H1 review')
      : t('下半年回顾', 'H2 review'))
    : t('年度回顾', 'Year review');
  renderReviewPanel(root, summary, ctx, reviewTitle);
}

function renderYearGrid(
  root: HTMLElement,
  range: PeriodRange,
  tasks: TaskNode[],
  ctx: ViewRenderContext,
): void {
  const timeline = root.createDiv({ cls: 'pl-year-timeline' });
  timeline.style.setProperty('--pl-year-months', String(range.months.length));

  const head = timeline.createDiv({ cls: 'pl-year-head' });
  head.createDiv({
    cls: 'pl-year-name-head',
    text: t('项目 / 需求', 'Project / Requirement'),
  });
  const monthHeads = head.createDiv({ cls: 'pl-year-month-heads' });
  for (const month of range.months) {
    const isCurrent = ctx.today.slice(0, 7) === month.slice(0, 7);
    const cell = monthHeads.createDiv({
      cls: `pl-year-month-head${isCurrent ? ' is-current' : ''}`,
      attr: { 'data-month': month.slice(0, 7) },
    });
    cell.createSpan({
      cls: 'pl-year-month-label',
      text: formatMonthLabel(month, ctx.chinese),
    });
    cell.createSpan({
      cls: 'pl-year-month-count',
      text: String(monthOverlapCount(month, tasks)),
    });
  }

  const body = timeline.createDiv({ cls: 'pl-year-body' });
  for (const group of orderProjects(ctx, tasks)) {
    const groupRow = body.createDiv({ cls: 'pl-year-group-row' });
    const sticky = groupRow.createDiv({ cls: 'pl-year-group-sticky' });
    createProjectDot(sticky, group.name);
    sticky.createSpan({
      cls: 'pl-year-group-name',
      text: projectDisplayName(group.name, ctx.chinese),
    });
    sticky.createSpan({
      cls: 'pl-year-group-count',
      text: String(group.tasks.length),
    });
    groupRow.createDiv({ cls: 'pl-year-group-rest' });

    for (const task of group.tasks) {
      renderYearRow(body, range, task, ctx);
    }
  }
}

function renderYearRow(
  parent: HTMLElement,
  range: PeriodRange,
  task: TaskNode,
  ctx: ViewRenderContext,
): void {
  const titleText = task.displayText || t('（未命名需求）', '(Untitled requirement)');
  const row = parent.createDiv({
    cls: `pl-year-row${task.checked ? ' is-done' : ''}`,
    attr: { 'data-task-id': task.id, 'data-project': task.project },
  });
  attachTaskContextMenu(row, task, ctx);

  const name = row.createDiv({ cls: 'pl-year-name' });
  createCheckButton(
    name,
    task.checked,
    task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
    () => ctx.actions.toggleTask(task),
    'pl-check-sm',
  );
  const title = name.createEl('button', {
    cls: 'pl-year-task-title',
    text: titleText,
    attr: { type: 'button', title: titleText },
  });
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openTask(task, event);
  });
  name.createSpan({
    cls: 'pl-year-date',
    text: taskRangeLabel(task),
  });
  createIconButton(
    name,
    'ellipsis',
    t('更多操作', 'More actions'),
    (event) => ctx.actions.openMenu(event, task),
    'pl-year-more',
  );

  const track = row.createDiv({ cls: 'pl-year-track' });
  for (const month of range.months) {
    const isCurrent = ctx.today.slice(0, 7) === month.slice(0, 7);
    track.createDiv({
      cls: `pl-year-cell${isCurrent ? ' is-current' : ''}`,
      attr: { 'data-month': month.slice(0, 7) },
    });
  }

  const span = monthSpanForTask(range, task);
  if (!span) return;
  const dates = taskDateRange(task);
  if (!dates) return;
  const rangeText = dates.start === dates.end
    ? formatShortDate(dates.end)
    : `${formatShortDate(dates.start)} – ${formatShortDate(dates.end)}`;
  const sameMonth = dates.start.slice(0, 7) === dates.end.slice(0, 7);
  const single = span.startIndex === span.endIndex && sameMonth;
  const bar = track.createEl('button', {
    cls: `pl-year-bar${single ? ' is-single' : ''}${task.checked ? ' is-done' : ''}`,
    attr: {
      type: 'button',
      title: rangeText,
      'aria-label': t(`日期：${rangeText}`, `Dates: ${rangeText}`),
    },
  });
  bar.style.gridColumn = `${span.startIndex + 1} / ${span.endIndex + 2}`;
  bar.textContent = single
    ? String(Number(dates.end.slice(8, 10)))
    : `${compactDate(dates.start)} – ${compactDate(dates.end)}`;
  bar.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openDatePicker(task);
  });
}

function renderYearMonths(
  root: HTMLElement,
  range: PeriodRange,
  tasks: TaskNode[],
  ctx: ViewRenderContext,
): void {
  const wrap = root.createDiv({ cls: 'pl-year-months-list' });
  const byMonth = new Map<number, TaskNode[]>();
  for (const task of tasks) {
    const span = monthSpanForTask(range, task);
    if (!span) continue;
    const list = byMonth.get(span.startIndex) ?? [];
    list.push(task);
    byMonth.set(span.startIndex, list);
  }
  for (let index = 0; index < range.months.length; index += 1) {
    const month = range.months[index];
    if (!month) continue;
    const monthTasks = (byMonth.get(index) ?? []).slice().sort((a, b) => {
      const aRange = taskDateRange(a);
      const bRange = taskDateRange(b);
      const aKey = aRange ? `${aRange.start}|${aRange.end}` : '';
      const bKey = bRange ? `${bRange.start}|${bRange.end}` : '';
      return aKey.localeCompare(bKey) || a.line - b.line;
    });
    const isCurrent = ctx.today.slice(0, 7) === month.slice(0, 7);
    const section = wrap.createEl('section', {
      cls: `pl-year-month${isCurrent ? ' is-current' : ''}${monthTasks.length === 0 ? ' is-empty' : ''}`,
      attr: { 'data-month': month.slice(0, 7) },
    });
    const head = section.createDiv({ cls: 'pl-year-month-head' });
    head.createSpan({ cls: 'pl-year-month-dot' });
    head.createSpan({
      cls: 'pl-year-month-label',
      text: formatMonthLabel(month, ctx.chinese),
    });
    head.createSpan({
      cls: 'pl-year-month-count',
      text: String(monthTasks.length),
    });
    if (monthTasks.length === 0) {
      section.createDiv({
        cls: 'pl-year-month-empty',
        text: t('本月无排期', 'Nothing this month'),
      });
      continue;
    }
    const list = section.createDiv({ cls: 'pl-year-month-list' });
    for (const task of monthTasks) {
      renderYearMonthRow(list, task, ctx);
    }
  }
}

function renderYearMonthRow(
  parent: HTMLElement,
  task: TaskNode,
  ctx: ViewRenderContext,
): void {
  const titleText = task.displayText || t('（未命名需求）', '(Untitled requirement)');
  const row = parent.createDiv({
    cls: `pl-year-vrow${task.checked ? ' is-done' : ''}`,
    attr: { 'data-task-id': task.id },
  });
  attachTaskContextMenu(row, task, ctx);
  const main = row.createDiv({ cls: 'pl-year-vrow-main' });
  createCheckButton(
    main,
    task.checked,
    task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
    () => ctx.actions.toggleTask(task),
    'pl-check-sm',
  );
  const title = main.createEl('button', {
    cls: 'pl-year-task-title',
    text: titleText,
    attr: { type: 'button', title: titleText },
  });
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openTask(task, event);
  });
  createIconButton(
    main,
    'ellipsis',
    t('更多操作', 'More actions'),
    (event) => ctx.actions.openMenu(event, task),
    'pl-year-more',
  );
  const meta = row.createDiv({ cls: 'pl-year-vrow-meta' });
  if (ctx.projectFilter === ALL_PROJECTS) {
    const project = meta.createSpan({ cls: 'pl-q-project' });
    createProjectDot(project, task.project);
    project.createSpan({
      text: projectDisplayName(task.project, ctx.chinese),
    });
  }
  const dates = taskDateRange(task);
  if (dates && task.dailyDate && !task.due && !task.start) {
    meta.createSpan({
      cls: 'pl-year-date',
      text: formatShortDate(dates.end),
    });
  } else {
    createPeriodDateButton(meta, task, ctx);
  }
  const doneDate = task.checked ? completionDate(task) : null;
  if (doneDate) {
    meta.createSpan({
      cls: 'pl-year-done-date',
      text: t(`完成于 ${formatShortDate(doneDate)}`, `Done ${formatShortDate(doneDate)}`),
    });
  }
}
