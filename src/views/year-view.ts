import { t } from '../i18n.ts';
import { isRequirement } from '../parser.ts';
import {
  buildMonthStats,
  buildPeriodSummary,
  buildProjectPeriodStats,
  carryOverTasks,
  formatMonthLabel,
  formatPeriodLabel,
  quartersInRange,
  shiftYearAnchor,
  yearScopeRange,
} from '../period.ts';
import type { PeriodRange, YearScope } from '../period.ts';
import type { TaskNode } from '../types.ts';
import {
  ALL_PROJECTS,
  createIconButton,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';
import {
  periodScopedTasks,
  renderPeriodSummary,
  renderProjectStats,
  renderReviewPanel,
  renderTaskSection,
  renderUnscheduledPanel,
} from './period-shared.ts';

const SCOPES: { value: YearScope; zh: string; en: string }[] = [
  { value: 'h1', zh: '上半年', en: 'H1' },
  { value: 'full', zh: '全年', en: 'Full year' },
  { value: 'h2', zh: '下半年', en: 'H2' },
];

function monthSpanLabel(range: PeriodRange): string {
  const first = range.months[0];
  const last = range.months[range.months.length - 1];
  if (!first || !last) return '';
  const startMonth = Number(first.slice(5, 7));
  const endMonth = Number(last.slice(5, 7));
  return `${startMonth}–${endMonth} 月`;
}

function rangeDefaultDate(range: PeriodRange, today: string): string {
  return today >= range.start && today <= range.end ? today : range.start;
}

function renderQuarterCards(
  host: HTMLElement,
  range: PeriodRange,
  tasks: TaskNode[],
  ctx: ViewRenderContext,
): void {
  const quarters = quartersInRange(range);
  if (quarters.length === 0) return;
  const section = host.createEl('section', { cls: 'pl-year-overview' });
  const head = section.createDiv({ cls: 'pl-section-head' });
  head.createEl('h3', { cls: 'pl-section-title', text: t('季度概览', 'Quarter overview') });
  head.createSpan({
    cls: 'pl-section-hint',
    text: t('点季度进入季度规划与复盘', 'Open a quarter to plan and review it'),
  });
  const grid = section.createDiv({ cls: 'pl-quarter-cards' });
  for (const quarter of quarters) {
    const quarterSummary = buildPeriodSummary(tasks, quarter, ctx.today);
    const total = quarterSummary.done.length + quarterSummary.open.length;
    const isCurrent = ctx.today >= quarter.start && ctx.today <= quarter.end;
    const card = grid.createEl('button', {
      cls: `pl-quarter-card${isCurrent ? ' is-current' : ''}${total === 0 ? ' is-empty' : ''}`,
      attr: {
        type: 'button',
        'data-quarter': `Q${quarter.quarter}`,
        title: t(`打开 ${formatPeriodLabel(quarter, true)}`, `Open ${formatPeriodLabel(quarter, false)}`),
      },
    });
    const top = card.createSpan({ cls: 'pl-quarter-card-top' });
    top.createSpan({
      cls: 'pl-quarter-card-name',
      text: `Q${quarter.quarter}`,
    });
    top.createSpan({
      cls: 'pl-quarter-card-range',
      text: monthSpanLabel(quarter),
    });
    if (isCurrent) {
      top.createSpan({ cls: 'pl-quarter-card-now', text: t('本季', 'Now') });
    }
    const stats = card.createSpan({ cls: 'pl-quarter-card-stats' });
    stats.createSpan({
      cls: 'pl-quarter-card-done',
      text: t(`完成 ${quarterSummary.done.length}`, `${quarterSummary.done.length} done`),
    });
    stats.createSpan({
      cls: 'pl-quarter-card-open',
      text: t(`进行 ${quarterSummary.open.length}`, `${quarterSummary.open.length} open`),
    });
    const bar = card.createSpan({ cls: 'pl-progress-bar pl-quarter-card-bar' });
    const fill = bar.createSpan({ cls: 'pl-progress-fill' });
    fill.style.width = `${Math.round((quarterSummary.completionRate ?? 0) * 100)}%`;
    card.createSpan({
      cls: 'pl-quarter-card-rate',
      text: quarterSummary.completionRate === null
        ? t('暂无排期', 'Nothing scheduled')
        : `${Math.round(quarterSummary.completionRate * 100)}%`,
    });
    card.addEventListener('click', () => ctx.actions.openQuarter(quarter.start));
  }
}

function renderMonthStrip(
  host: HTMLElement,
  range: PeriodRange,
  summary: ReturnType<typeof buildPeriodSummary>,
  ctx: ViewRenderContext,
): void {
  const stats = buildMonthStats(range, summary);
  if (stats.length === 0) return;
  const max = Math.max(1, ...stats.map((stat) => stat.done + stat.open));
  const section = host.createEl('section', { cls: 'pl-year-months' });
  const head = section.createDiv({ cls: 'pl-section-head' });
  head.createEl('h3', { cls: 'pl-section-title', text: t('月度节奏', 'Monthly rhythm') });
  head.createSpan({
    cls: 'pl-section-hint',
    text: t('格子里是当月完成 + 进行中的需求数；点月份打开日历', 'Cells count done + open requirements; click a month to open the calendar'),
  });
  const grid = section.createDiv({ cls: 'pl-month-strip' });
  for (const stat of stats) {
    const total = stat.done + stat.open;
    const monthKey = stat.month.slice(0, 7);
    const isCurrent = ctx.today.slice(0, 7) === monthKey;
    const chip = grid.createEl('button', {
      cls: `pl-month-chip${isCurrent ? ' is-current' : ''}${total === 0 ? ' is-empty' : ''}`,
      attr: {
        type: 'button',
        'data-month': monthKey,
        title: t(
          `${formatMonthLabel(stat.month, true)} · 完成 ${stat.done} · 进行 ${stat.open} · 点击打开日历`,
          `${formatMonthLabel(stat.month, false)} · done ${stat.done} · open ${stat.open} · click to open calendar`,
        ),
      },
    });
    chip.createSpan({
      cls: 'pl-month-chip-label',
      text: formatMonthLabel(stat.month, ctx.chinese),
    });
    const meter = chip.createSpan({ cls: 'pl-month-chip-meter' });
    const fill = meter.createSpan({ cls: 'pl-month-chip-fill' });
    fill.style.height = total > 0
      ? `${Math.max(12, Math.round((total / max) * 100))}%`
      : '0%';
    chip.createSpan({
      cls: 'pl-month-chip-count',
      text: total > 0 ? String(total) : '·',
    });
    chip.addEventListener('click', () => ctx.actions.openMonth(stat.month));
  }
}

export function renderYearView(host: HTMLElement, ctx: ViewRenderContext): void {
  const root = host.createDiv({ cls: 'pl-period-view pl-year-view' });
  const range = yearScopeRange(ctx.yearAnchor, ctx.yearScope);
  const scoped = periodScopedTasks(ctx);
  const summary = buildPeriodSummary(scoped, range, ctx.today);
  const requirements = scoped.filter(isRequirement);
  const carryOver = carryOverTasks(requirements, range);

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
    cls: 'pl-period-hint',
    text: t(
      '看季度产出与项目进展，回顾完成情况，处理未完成与结转',
      'Review quarterly outcomes and project progress, then handle open and carried-over work',
    ),
  });
  toolbar.createSpan({
    cls: 'pl-period-count',
    text: t(
      `${summary.done.length + summary.open.length} 条周期内任务`,
      `${summary.done.length + summary.open.length} in period`,
    ),
  });

  renderPeriodSummary(root, summary, ctx);
  renderQuarterCards(root, range, scoped, ctx);
  renderMonthStrip(root, range, summary, ctx);

  const layout = root.createDiv({ cls: 'pl-period-layout' });
  const mainCol = layout.createDiv({ cls: 'pl-period-plan-col' });
  const sideCol = layout.createDiv({ cls: 'pl-period-review-col' });

  renderProjectStats(
    mainCol,
    buildProjectPeriodStats(requirements, summary, range),
    ctx,
    { includeBacklogOnly: true },
  );

  const reviewTitle = range.scope === 'half'
    ? (range.half === 1
      ? t('上半年已完成', 'Completed in H1')
      : t('下半年已完成', 'Completed in H2'))
    : t('年度已完成', 'Completed this year');
  renderReviewPanel(mainCol, summary, ctx, reviewTitle);

  renderTaskSection(sideCol, summary.open, ctx, {
    title: t('本期未完成', 'Open this period'),
    icon: 'clock',
    badge: t(`${summary.open.length} 条`, `${summary.open.length} open`),
    note: t(
      '本期内已排期、到期或进行中，但仍未完成的需求。点日期可改期，或用 ⋯ 回到未排期 / 删除。',
      'Requirements scheduled in or overlapping this period that are still open. Click a date to reschedule, or use ⋯ to clear / delete.',
    ),
    emptyText: t('本期没有未完成的排期需求。', 'No open scheduled requirements in this period.'),
    showProject: ctx.projectFilter === ALL_PROJECTS,
    className: 'pl-open-tasks',
  });

  renderTaskSection(sideCol, carryOver, ctx, {
    title: t('往期结转', 'Carried over'),
    icon: 'history',
    badge: t(`${carryOver.length} 条未完成`, `${carryOver.length} open`),
    note: t(
      '到期日早于本周期、至今仍未完成的需求。点日期可改期，或用 ⋯ 回到未排期 / 删除。',
      'Open tasks dated before this period. Click a date to reschedule, or use ⋯ to clear / delete.',
    ),
    variant: 'details',
    open: carryOver.length > 0 && carryOver.length <= 5,
    showProject: ctx.projectFilter === ALL_PROJECTS,
    className: 'pl-carryover',
  });

  renderUnscheduledPanel(root, summary.unscheduled, ctx, {
    defaultDate: rangeDefaultDate(range, ctx.today),
    hint: t('展开后点日期排入本期', 'Expand and click a date to schedule it'),
  });
}
