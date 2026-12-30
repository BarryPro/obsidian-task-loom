import { setIcon } from 'obsidian';
import {
  buildMonthGrid,
  formatLongDate,
  formatMonthLabel,
  formatShortDate,
  monthStart,
  shiftMonth,
  weekdayShortLabels,
} from '../dates.ts';
import { t } from '../i18n.ts';
import { isRequirement, taskMap } from '../parser.ts';
import type { TaskNode } from '../types.ts';
import { renderBacklog } from './backlog.ts';
import {
  accentClass,
  canUseNativeDrag,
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

  const visible = requirements.filter((task) => ctx.showCompleted || !task.checked);
  const unscheduled = requirements.filter((task) => !task.due && !task.checked);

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
  const calendarMonth = monthStart(ctx.calendarMonth);
  const monthKey = calendarMonth.slice(0, 7);
  const selectedDate = ctx.selectedDate.slice(0, 7) === monthKey
    ? ctx.selectedDate
    : (ctx.today.slice(0, 7) === monthKey ? ctx.today : calendarMonth);
  const scheduledThisMonth = visible.filter(
    (task) => task.due && task.due.slice(0, 7) === monthKey,
  ).length;
  const selectedTasks = visible
    .filter((task) => task.due === selectedDate)
    .sort(compareDayTasks);
  const selectedCollected = visible
    .filter(
      (task) => task.source === 'daily'
        && task.dailyDate === selectedDate
        && task.due !== selectedDate,
    )
    .sort(compareDayTasks);
  const selectedTotal = selectedTasks.length + selectedCollected.length;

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
    cls: 'pl-cal-summary',
    text: t(`${scheduledThisMonth} 条已排期`, `${scheduledThisMonth} scheduled`),
  });

  if (selectedTotal === 0 && unscheduled.length > 0) {
    const banner = main.createDiv({ cls: 'pl-cal-banner', attr: { role: 'status' } });
    const bannerIcon = banner.createSpan({ cls: 'pl-cal-banner-icon' });
    setIcon(bannerIcon, 'calendar-plus');
    const bannerText = banner.createDiv({ cls: 'pl-cal-banner-text' });
    bannerText.createDiv({
      cls: 'pl-cal-banner-title',
      text: scheduledThisMonth === 0
        ? t('这个月还没有排期任务', 'Nothing scheduled this month')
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

  const scroll = main.createDiv({ cls: 'pl-cal-scroll' });
  const surface = scroll.createDiv({ cls: 'pl-cal-surface' });
  const weekdays = surface.createDiv({ cls: 'pl-cal-weekdays' });
  for (const label of weekdayShortLabels(ctx.chinese)) {
    weekdays.createDiv({ cls: 'pl-cal-weekday', text: label });
  }

  const grid = surface.createDiv({
    cls: 'pl-cal-grid',
    attr: { role: 'grid', 'aria-label': formatMonthLabel(calendarMonth, ctx.chinese) },
  });
  const cells = buildMonthGrid(calendarMonth, ctx.today);
  for (const cell of cells) {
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

    const dayHead = day.createDiv({ cls: 'pl-cal-day-head' });
    dayHead.createSpan({ cls: 'pl-cal-day-number', text: String(cell.day) });
    if (cell.day === 1) {
      const month = Number(cell.iso.slice(5, 7));
      dayHead.createSpan({
        cls: 'pl-cal-day-month',
        text: ctx.chinese ? `${month}月` : `${cell.iso.slice(5, 7)}`,
      });
    }

    const dayTasks = visible
      .filter((task) => task.due === cell.iso)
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
