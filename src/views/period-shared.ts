import { setIcon } from 'obsidian';
import { formatShortDate } from '../dates.ts';
import { t } from '../i18n.ts';
import {
  compareTasksByDate,
  completionDate,
  taskDateRange,
} from '../period.ts';
import type { PeriodSummary, ProjectPeriodStat } from '../period.ts';
import { DAILY_GROUP, projectDisplayName } from '../types.ts';
import type { TaskNode } from '../types.ts';
import {
  ALL_PROJECTS,
  attachTaskContextMenu,
  createCheckButton,
  createIconButton,
  createProjectDot,
  matchesProject,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';

export function periodScopedTasks(ctx: ViewRenderContext): TaskNode[] {
  return ctx.tasks.filter((task) =>
    matchesProject(task, ctx.projectFilter)
    && (task.source !== 'daily' || ctx.projectFilter === DAILY_GROUP),
  );
}

export function taskRangeLabel(task: TaskNode): string {
  const range = taskDateRange(task);
  if (!range) return '';
  if (range.start === range.end) return formatShortDate(range.end);
  return `${formatShortDate(range.start)} – ${formatShortDate(range.end)}`;
}

export function createPeriodDateButton(
  parent: HTMLElement,
  task: TaskNode,
  ctx: ViewRenderContext,
  fallbackLabel?: string,
  defaultDate?: string,
): HTMLButtonElement {
  const label = fallbackLabel ?? taskRangeLabel(task) ?? '';
  const classes = ['pl-q-date-btn'];
  if (!label) classes.push('is-empty');
  if (!task.checked && task.due && task.due < ctx.today) classes.push('is-overdue');
  if (!task.checked && task.due === ctx.today) classes.push('is-today');
  const button = parent.createEl('button', {
    cls: classes.join(' '),
    attr: {
      type: 'button',
      title: t('安排或修改日期', 'Schedule or change date'),
      'aria-label': t('安排或修改日期', 'Schedule or change date'),
    },
  });
  const icon = button.createSpan({ cls: 'pl-q-date-icon' });
  setIcon(icon, 'calendar');
  button.createSpan({ text: label || t('排期', 'Schedule') });
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    if (defaultDate) ctx.actions.openDatePickerAt(task, defaultDate);
    else ctx.actions.openDatePicker(task);
  });
  return button;
}

export function renderPeriodSummary(
  host: HTMLElement,
  summary: PeriodSummary,
  ctx: ViewRenderContext,
): void {
  const total = summary.done.length + summary.open.length;
  const rate = summary.completionRate;
  const cards = [
    {
      key: 'done',
      label: t('已完成', 'Done'),
      value: String(summary.done.length),
      sub: t('周期内完成', 'Completed in period'),
      tone: summary.done.length > 0 ? 'is-good' : '',
    },
    {
      key: 'open',
      label: t('进行中', 'Open'),
      value: String(summary.open.length),
      sub: t('排期在本周期', 'Scheduled in period'),
      tone: '',
    },
    {
      key: 'rate',
      label: t('完成率', 'Completion'),
      value: rate === null ? '—' : `${Math.round(rate * 100)}%`,
      sub: `${summary.done.length}/${total}`,
      tone: '',
    },
    {
      key: 'overdue',
      label: t('逾期', 'Overdue'),
      value: String(summary.overdue.length),
      sub: t('仍未完成', 'Still open'),
      tone: summary.overdue.length > 0 ? 'is-warn' : '',
    },
    {
      key: 'unscheduled',
      label: t('未排期', 'Unscheduled'),
      value: String(summary.unscheduled.length),
      sub: t('还没有日期', 'No date yet'),
      tone: '',
    },
  ];
  const grid = host.createDiv({ cls: 'pl-summary-grid' });
  for (const card of cards) {
    const el = grid.createDiv({
      cls: `pl-summary-card pl-summary-${card.key} ${card.tone}`.trim(),
      attr: { 'data-summary': card.key },
    });
    el.createSpan({ cls: 'pl-summary-value', text: card.value });
    el.createSpan({ cls: 'pl-summary-label', text: card.label });
    el.createSpan({ cls: 'pl-summary-sub', text: card.sub });
  }
}

interface TaskRowOptions {
  showProject?: boolean;
  dateLabel?: string;
  hideDate?: boolean;
  checked?: boolean;
  dateDefault?: string;
}

export function renderTaskRow(
  parent: HTMLElement,
  task: TaskNode,
  ctx: ViewRenderContext,
  options: TaskRowOptions = {},
): HTMLElement {
  const titleText = task.displayText || t('（未命名需求）', '(Untitled requirement)');
  const row = parent.createDiv({
    cls: `pl-period-row${task.checked ? ' is-done' : ''}`,
    attr: { 'data-task-id': task.id },
  });
  attachTaskContextMenu(row, task, ctx);

  createCheckButton(
    row,
    task.checked,
    task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
    () => ctx.actions.toggleTask(task),
    'pl-check-sm',
  );

  if (options.showProject) {
    createProjectDot(row, task.project, 'pl-period-project-dot');
  }

  const title = row.createEl('button', {
    cls: 'pl-period-row-title',
    text: titleText,
    attr: { type: 'button', title: titleText },
  });
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openTask(task, event);
  });

  if (options.showProject) {
    row.createSpan({
      cls: 'pl-period-row-project',
      text: projectDisplayName(task.project, ctx.chinese),
    });
  }

  if (!options.hideDate) {
    if (options.dateLabel) {
      row.createSpan({ cls: 'pl-period-row-date', text: options.dateLabel });
    } else {
      createPeriodDateButton(row, task, ctx, undefined, options.dateDefault);
    }
  }

  createIconButton(
    row,
    'ellipsis',
    t('更多操作', 'More actions'),
    (event) => ctx.actions.openMenu(event, task),
    'pl-period-row-more',
  );
  return row;
}

function orderProjects(projects: string[], ctx: ViewRenderContext): string[] {
  const ordered: string[] = [];
  for (const project of ctx.projects) {
    if (projects.includes(project.name)) ordered.push(project.name);
  }
  for (const name of projects) {
    if (!ordered.includes(name)) ordered.push(name);
  }
  return ordered;
}

export function renderProjectStats(
  host: HTMLElement,
  stats: ProjectPeriodStat[],
  ctx: ViewRenderContext,
  options: { includeBacklogOnly?: boolean } = {},
): void {
  const visible = stats.filter((stat) =>
    stat.done > 0
    || stat.open > 0
    || stat.carryOver > 0
    || (options.includeBacklogOnly === true && stat.backlog > 0),
  );
  if (visible.length === 0) return;
  const ordered = orderProjects(visible.map((stat) => stat.project), ctx)
    .map((project) => visible.find((stat) => stat.project === project))
    .filter((stat): stat is ProjectPeriodStat => Boolean(stat));
  const panel = host.createEl('section', { cls: 'pl-review pl-progress' });
  const head = panel.createDiv({ cls: 'pl-review-head' });
  const titleWrap = head.createDiv({ cls: 'pl-review-title-wrap' });
  const icon = titleWrap.createSpan({ cls: 'pl-review-icon' });
  setIcon(icon, 'folder');
  titleWrap.createSpan({ cls: 'pl-review-title', text: t('项目进展', 'Project progress') });
  head.createSpan({
    cls: 'pl-review-badge pl-progress-badge',
    text: t('完成 / 进行中 / 未排期', 'Done / open / backlog'),
  });
  const list = panel.createDiv({ cls: 'pl-progress-list' });
  for (const stat of ordered) {
    const total = stat.done + stat.open;
    const rate = stat.completionRate;
    const row = list.createDiv({
      cls: `pl-progress-row${total === 0 ? ' is-empty' : ''}`,
      attr: { 'data-project': stat.project },
    });
    const top = row.createDiv({ cls: 'pl-progress-top' });
    createProjectDot(top, stat.project);
    top.createSpan({
      cls: 'pl-progress-name',
      text: projectDisplayName(stat.project, ctx.chinese),
    });
    top.createSpan({
      cls: 'pl-progress-value',
      text: total > 0
        ? `${stat.done}/${total} · ${Math.round((rate ?? 0) * 100)}%`
        : t('暂无排期', 'Nothing scheduled'),
    });
    const bar = row.createDiv({ cls: 'pl-progress-bar' });
    const fill = bar.createDiv({ cls: 'pl-progress-fill' });
    fill.style.width = `${Math.round((rate ?? 0) * 100)}%`;
    const metaParts: string[] = [];
    if (stat.backlog > 0) {
      metaParts.push(t(`未排期 ${stat.backlog}`, `${stat.backlog} unscheduled`));
    }
    if (stat.carryOver > 0) {
      metaParts.push(t(`结转 ${stat.carryOver}`, `${stat.carryOver} carried over`));
    }
    if (metaParts.length > 0) {
      row.createSpan({ cls: 'pl-progress-meta', text: metaParts.join(' · ') });
    }
  }
}

export interface TaskSectionOptions {
  title: string;
  icon: string;
  badge?: string;
  note?: string;
  emptyText?: string;
  showProject?: boolean;
  defaultDate?: string;
  variant?: 'section' | 'details';
  open?: boolean;
  className?: string;
}

export function renderTaskSection(
  host: HTMLElement,
  tasks: TaskNode[],
  ctx: ViewRenderContext,
  options: TaskSectionOptions,
): void {
  if (tasks.length === 0 && !options.emptyText) return;
  const collapsible = options.variant === 'details';
  const classes = `pl-review pl-task-section${options.className ? ` ${options.className}` : ''}`;
  const panel = collapsible
    ? host.createEl('details', { cls: classes })
    : host.createEl('section', { cls: classes });
  if (collapsible) (panel as HTMLDetailsElement).open = options.open ?? false;
  const head = collapsible
    ? panel.createEl('summary', { cls: 'pl-review-head pl-task-section-summary' })
    : panel.createDiv({ cls: 'pl-review-head' });
  const titleWrap = head.createSpan({ cls: 'pl-review-title-wrap' });
  const icon = titleWrap.createSpan({ cls: 'pl-review-icon' });
  setIcon(icon, options.icon);
  titleWrap.createSpan({ cls: 'pl-review-title', text: options.title });
  if (options.badge) {
    head.createSpan({ cls: 'pl-review-badge pl-task-section-badge', text: options.badge });
  }
  if (options.note) panel.createDiv({ cls: 'pl-review-note', text: options.note });
  if (tasks.length === 0) {
    panel.createDiv({ cls: 'pl-review-empty', text: options.emptyText ?? '' });
    return;
  }
  const list = panel.createDiv({ cls: 'pl-review-list' });
  const sorted = tasks
    .slice()
    .sort((a, b) =>
      compareTasksByDate(a, b) || a.project.localeCompare(b.project, 'zh-CN'));
  for (const task of sorted) {
    renderTaskRow(list, task, ctx, {
      showProject: options.showProject ?? ctx.projectFilter === ALL_PROJECTS,
      dateDefault: options.defaultDate,
    });
  }
}

export function renderReviewPanel(
  host: HTMLElement,
  summary: PeriodSummary,
  ctx: ViewRenderContext,
  title?: string,
): void {
  const panel = host.createEl('section', { cls: 'pl-review' });
  const head = panel.createDiv({ cls: 'pl-review-head' });
  const titleWrap = head.createDiv({ cls: 'pl-review-title-wrap' });
  const icon = titleWrap.createSpan({ cls: 'pl-review-icon' });
  setIcon(icon, 'history');
  titleWrap.createSpan({
    cls: 'pl-review-title',
    text: title ?? t('本周期回顾', 'Period review'),
  });
  head.createSpan({
    cls: 'pl-review-badge',
    text: t(`已完成 ${summary.done.length}`, `${summary.done.length} done`),
  });
  if (summary.completionRate !== null) {
    head.createSpan({
      cls: 'pl-review-rate',
      text: `${Math.round(summary.completionRate * 100)}%`,
    });
  }
  panel.createDiv({
    cls: 'pl-review-note',
    text: t(
      '已完成按 ✅ 完成日期统计；未写 ✅ 的按 📅 / ⏳ 日期归入周期。未标日期的已完成单独列出，不计入周期统计。',
      'Completed tasks use ✅ completion dates; without ✅ they fall back to 📅 / ⏳ dates. Undated completed tasks are listed separately and excluded from period totals.',
    ),
  });

  if (summary.done.length === 0) {
    panel.createDiv({
      cls: 'pl-review-empty',
      text: t('本周期暂无有日期的已完成任务。', 'No dated completed tasks in this period.'),
    });
  } else {
    const list = panel.createDiv({ cls: 'pl-review-list' });
    const byProject = new Map<string, TaskNode[]>();
    for (const task of summary.done) {
      const entries = byProject.get(task.project) ?? [];
      entries.push(task);
      byProject.set(task.project, entries);
    }
    const showGroups = ctx.projectFilter === ALL_PROJECTS && byProject.size > 1;
    for (const project of orderProjects([...byProject.keys()], ctx)) {
      const tasks = (byProject.get(project) ?? []).slice().sort((a, b) => {
        const aDate = completionDate(a) ?? '';
        const bDate = completionDate(b) ?? '';
        return bDate.localeCompare(aDate) || a.line - b.line;
      });
      const group = list.createDiv({ cls: 'pl-review-group' });
      if (showGroups) {
        const groupHead = group.createDiv({ cls: 'pl-review-group-head' });
        createProjectDot(groupHead, project);
        groupHead.createSpan({
          cls: 'pl-review-group-name',
          text: projectDisplayName(project, ctx.chinese),
        });
        groupHead.createSpan({
          cls: 'pl-review-group-count',
          text: String(tasks.length),
        });
      }
      for (const task of tasks) {
        const date = completionDate(task);
        renderTaskRow(group, task, ctx, {
          showProject: !showGroups && ctx.projectFilter === ALL_PROJECTS,
          dateLabel: date ? formatShortDate(date) : undefined,
        });
      }
    }
  }

  if (summary.completedUndated.length > 0) {
    const details = panel.createEl('details', {
      cls: 'pl-review-undated',
      attr: { 'data-review': 'undated' },
    });
  if (summary.done.length === 0 && summary.completedUndated.length <= 5) details.open = true;
    const summaryEl = details.createEl('summary', { cls: 'pl-review-undated-summary' });
    summaryEl.createSpan({
      text: t(
        `未标注日期的已完成 · ${summary.completedUndated.length}`,
        `Undated completed · ${summary.completedUndated.length}`,
      ),
    });
    summaryEl.createSpan({
      cls: 'pl-review-undated-hint',
      text: t('不计入周期统计', 'Excluded from period totals'),
    });
    const list = details.createDiv({ cls: 'pl-review-list' });
    const tasks = summary.completedUndated
      .filter((task) => matchesProject(task, ctx.projectFilter))
      .slice()
      .sort((a, b) =>
        a.project.localeCompare(b.project, 'zh-CN') || a.line - b.line);
    for (const task of tasks) {
      renderTaskRow(list, task, ctx, {
        showProject: ctx.projectFilter === ALL_PROJECTS,
        hideDate: true,
      });
    }
  }
}

export function renderUnscheduledPanel(
  host: HTMLElement,
  tasks: TaskNode[],
  ctx: ViewRenderContext,
  options: { defaultDate?: string; hint?: string; open?: boolean } = {},
): void {
  if (tasks.length === 0) return;
  const details = host.createEl('details', {
    cls: 'pl-unscheduled',
    attr: { 'data-unscheduled': 'true' },
  });
  details.open = options.open ?? false;
  const summary = details.createEl('summary', { cls: 'pl-unscheduled-summary' });
  summary.createSpan({
    text: t(`未排期需求 · ${tasks.length}`, `Unscheduled · ${tasks.length}`),
  });
  summary.createSpan({
    cls: 'pl-unscheduled-hint',
    text: options.hint ?? t('展开后可安排日期', 'Expand to schedule'),
  });
  const list = details.createDiv({ cls: 'pl-unscheduled-list' });
  const sorted = tasks
    .filter((task) => matchesProject(task, ctx.projectFilter))
    .slice()
    .sort((a, b) =>
      a.project.localeCompare(b.project, 'zh-CN') || compareTasksByDate(a, b));
  if (ctx.projectFilter === ALL_PROJECTS) {
    for (const project of orderProjects([...new Set(sorted.map((task) => task.project))], ctx)) {
      const projectTasks = sorted.filter((task) => task.project === project);
      const group = list.createDiv({ cls: 'pl-unscheduled-group' });
      const head = group.createDiv({ cls: 'pl-unscheduled-group-head' });
      createProjectDot(head, project);
      head.createSpan({
        cls: 'pl-unscheduled-group-name',
        text: projectDisplayName(project, ctx.chinese),
      });
      head.createSpan({
        cls: 'pl-unscheduled-group-count',
        text: String(projectTasks.length),
      });
      for (const task of projectTasks) {
        renderTaskRow(group, task, ctx, {
          showProject: false,
          dateDefault: options.defaultDate,
        });
      }
    }
  } else {
    for (const task of sorted) {
      renderTaskRow(list, task, ctx, {
        showProject: false,
        dateDefault: options.defaultDate,
      });
    }
  }
}
