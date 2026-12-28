import {
  buildMonthGrid,
  formatMonthLabel,
  monthStart,
  shiftMonth,
  weekdayShortLabels,
} from '../dates.ts';
import { t } from '../i18n.ts';
import { isRequirement, taskMap } from '../parser.ts';
import type { TaskNode } from '../types.ts';
import {
  createIconButton,
  createTaskChip,
  matchesProject,
  readDraggedTaskId,
  renderEmpty,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';

export function renderCalendarView(host: HTMLElement, ctx: ViewRenderContext): void {
  const scoped = ctx.tasks.filter((task) => matchesProject(task, ctx.projectFilter));
  const byId = taskMap(scoped);
  const requirements = scoped.filter(isRequirement);

  if (requirements.length === 0) {
    renderEmpty(
      host,
      t('暂无需求任务', 'No requirement tasks yet'),
      t(
        '在项目主页写顶格的 - [ ] 需求，再用 📅 日期把它放到日历里。',
        'Write top-level - [ ] requirements and schedule them with a 📅 date.',
      ),
    );
    return;
  }

  const visible = requirements.filter((task) => ctx.showCompleted || !task.checked);
  const unscheduled = requirements.filter((task) => !task.due && !task.checked);
  const layout = host.createDiv({ cls: 'pl-calendar-layout' });

  renderUnscheduledTray(layout, unscheduled, ctx);

  const main = layout.createDiv({ cls: 'pl-calendar-main' });
  const calendarMonth = monthStart(ctx.calendarMonth);
  const monthKey = calendarMonth.slice(0, 7);
  const scheduledThisMonth = visible.filter(
    (task) => task.due && task.due.slice(0, 7) === monthKey,
  ).length;

  const toolbar = main.createDiv({ cls: 'pl-cal-toolbar' });
  const nav = toolbar.createDiv({ cls: 'pl-cal-nav' });
  createIconButton(
    nav,
    'chevron-left',
    t('上个月', 'Previous month'),
    () => ctx.setCalendarMonth(shiftMonth(calendarMonth, -1)),
    'pl-nav-btn',
  );
  nav.createEl('h3', {
    cls: 'pl-cal-month',
    text: formatMonthLabel(calendarMonth, ctx.chinese),
  });
  createIconButton(
    nav,
    'chevron-right',
    t('下个月', 'Next month'),
    () => ctx.setCalendarMonth(shiftMonth(calendarMonth, 1)),
    'pl-nav-btn',
  );
  const todayButton = toolbar.createEl('button', {
    cls: 'pl-ghost-btn',
    text: t('回到本月', 'This month'),
    attr: { type: 'button' },
  });
  todayButton.addEventListener('click', () => ctx.setCalendarMonth(monthStart(ctx.today)));
  toolbar.createSpan({
    cls: 'pl-cal-summary',
    text: t(`${scheduledThisMonth} 条需求已排期`, `${scheduledThisMonth} scheduled`),
  });

  const weekdays = main.createDiv({ cls: 'pl-cal-weekdays' });
  for (const label of weekdayShortLabels(ctx.chinese)) {
    weekdays.createDiv({ cls: 'pl-cal-weekday', text: label });
  }

  const grid = main.createDiv({ cls: 'pl-cal-grid' });
  const cells = buildMonthGrid(calendarMonth, ctx.today);
  for (const cell of cells) {
    const classes = ['pl-cal-day'];
    if (!cell.inMonth) classes.push('is-outside');
    if (cell.isToday) classes.push('is-today');
    if (cell.isWeekend) classes.push('is-weekend');
    const day = grid.createDiv({
      cls: classes.join(' '),
      attr: { 'data-date': cell.iso },
    });

    const dayHead = day.createDiv({ cls: 'pl-cal-day-head' });
    dayHead.createSpan({ cls: 'pl-cal-day-number', text: String(cell.day) });
    if (cell.day === 1) {
      const month = Number(cell.iso.slice(5, 7));
      dayHead.createSpan({
        cls: 'pl-cal-day-month',
        text: ctx.chinese ? `${month}月` : `${cell.iso.slice(5, 7)}`,
      });
    }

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
    const dayTasks = visible
      .filter((task) => task.due === cell.iso)
      .sort((a, b) => {
        const projectOrder = a.project.localeCompare(b.project, 'zh-CN');
        return projectOrder !== 0 ? projectOrder : a.line - b.line;
      });
    for (const task of dayTasks) {
      createTaskChip(chipHost, task, ctx, {
        hideDate: true,
        className: 'pl-cal-chip',
      });
    }
  }

  main.createDiv({
    cls: 'pl-hint',
    text: t(
      '拖动需求到日期即可改期；手机上点 ⋯ 选择“安排日期”。',
      'Drag a requirement to a day to reschedule it, or use ⋯ → Schedule date on mobile.',
    ),
  });
}

function renderUnscheduledTray(
  parent: HTMLElement,
  unscheduled: TaskNode[],
  ctx: ViewRenderContext,
): void {
  const tray = parent.createDiv({ cls: 'pl-tray pl-cal-tray' });
  const head = tray.createDiv({ cls: 'pl-tray-head' });
  head.createSpan({ cls: 'pl-tray-title', text: t('未排期', 'Unscheduled') });
  head.createSpan({ cls: 'pl-tray-count', text: String(unscheduled.length) });
  const list = tray.createDiv({ cls: 'pl-tray-list' });
  if (unscheduled.length === 0) {
    list.createDiv({
      cls: 'pl-tray-empty',
      text: t('所有未完成需求都已排期。', 'Every open requirement has a date.'),
    });
    return;
  }
  for (const task of unscheduled) {
    createTaskChip(list, task, ctx, { className: 'pl-tray-chip' });
  }
}
