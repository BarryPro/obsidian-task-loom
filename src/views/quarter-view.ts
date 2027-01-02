import { t } from '../i18n.ts';
import { isRequirement } from '../parser.ts';
import {
  buildPeriodSummary,
  buildProjectPeriodStats,
  carryOverTasks,
  compareTasksByDate,
  formatMonthLabel,
  formatPeriodLabel,
  quarterRange,
  taskCoversMonth,
} from '../period.ts';
import type { PeriodRange } from '../period.ts';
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
  renderTaskRow,
  renderTaskSection,
  renderUnscheduledPanel,
} from './period-shared.ts';

function rangeDefaultDate(range: PeriodRange, today: string): string {
  return today >= range.start && today <= range.end ? today : range.start;
}

function renderMonthPlan(
  host: HTMLElement,
  range: PeriodRange,
  tasks: TaskNode[],
  ctx: ViewRenderContext,
): void {
  const section = host.createEl('section', { cls: 'pl-month-plan' });
  const head = section.createDiv({ cls: 'pl-section-head' });
  head.createEl('h3', { cls: 'pl-section-title', text: t('本季规划', 'Quarter plan') });
  head.createSpan({
    cls: 'pl-section-hint',
    text: t(
      '按月排期；点日期可改期，复选框可直接完成',
      'Plan by month; click a date to reschedule or check tasks to complete them',
    ),
  });
  const requirements = tasks.filter(isRequirement);
  const grid = section.createDiv({ cls: 'pl-month-grid' });
  for (const month of range.months) {
    const monthKey = month.slice(0, 7);
    const isCurrent = ctx.today.slice(0, 7) === monthKey;
    const monthTasks = requirements
      .filter((task) => taskCoversMonth(task, month))
      .filter((task) => ctx.showCompleted || !task.checked)
      .slice()
      .sort(compareTasksByDate);
    const card = grid.createDiv({
      cls: `pl-month-card${isCurrent ? ' is-current' : ''}${monthTasks.length === 0 ? ' is-empty' : ''}`,
      attr: { 'data-month': monthKey },
    });
    const monthHead = card.createDiv({ cls: 'pl-month-head' });
    monthHead.createSpan({
      cls: 'pl-month-title',
      text: formatMonthLabel(month, ctx.chinese),
    });
    if (isCurrent) {
      monthHead.createSpan({
        cls: 'pl-month-now',
        text: t('本月', 'This month'),
      });
    }
    monthHead.createSpan({
      cls: 'pl-month-count',
      text: String(monthTasks.length),
    });
    const list = card.createDiv({ cls: 'pl-month-list' });
    if (monthTasks.length === 0) {
      list.createDiv({
        cls: 'pl-month-empty',
        text: t('本月暂无排期', 'Nothing scheduled'),
      });
      continue;
    }
    for (const task of monthTasks) {
      renderTaskRow(list, task, ctx, {
        showProject: ctx.projectFilter === ALL_PROJECTS,
      });
    }
  }
}

export function renderQuarterView(host: HTMLElement, ctx: ViewRenderContext): void {
  const root = host.createDiv({ cls: 'pl-period-view pl-quarter-view' });
  const range = quarterRange(ctx.quarterAnchor);
  const scoped = periodScopedTasks(ctx);
  const summary = buildPeriodSummary(scoped, range, ctx.today);
  const requirements = scoped.filter(isRequirement);
  const carryOver = carryOverTasks(requirements, range);
  const defaultDate = rangeDefaultDate(range, ctx.today);
  const hasPeriodTasks = summary.done.length + summary.open.length > 0;

  const toolbar = root.createDiv({ cls: 'pl-period-toolbar' });
  const nav = toolbar.createDiv({ cls: 'pl-period-nav' });
  createIconButton(
    nav,
    'chevron-left',
    t('上一季度', 'Previous quarter'),
    () => ctx.setQuarterAnchor(quarterRange(ctx.quarterAnchor, -1).start),
    'pl-nav-btn',
  );
  nav.createEl('h2', {
    cls: 'pl-period-title',
    text: formatPeriodLabel(range, ctx.chinese),
  });
  createIconButton(
    nav,
    'chevron-right',
    t('下一季度', 'Next quarter'),
    () => ctx.setQuarterAnchor(quarterRange(ctx.quarterAnchor, 1).start),
    'pl-nav-btn',
  );
  const todayButton = toolbar.createEl('button', {
    cls: 'pl-ghost-btn',
    text: t('本季度', 'This quarter'),
    attr: { type: 'button' },
  });
  todayButton.addEventListener('click', () => ctx.setQuarterAnchor(ctx.today));
  toolbar.createSpan({
    cls: 'pl-period-hint',
    text: t(
      '按月规划本季，回顾已完成、项目进展与往期结转',
      'Plan the quarter by month and review completed work, project progress and carry-over',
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

  if (!hasPeriodTasks) {
    root.createDiv({
      cls: 'pl-period-empty-hint',
      text: t(
        '本季还没有排期需求：展开下方「未排期需求」给需求安排日期，或到日历里创建任务。',
        'Nothing scheduled this quarter yet: expand "Unscheduled" below to date a requirement, or create tasks in the calendar.',
      ),
    });
  }

  const layout = root.createDiv({ cls: 'pl-period-layout' });
  const planCol = layout.createDiv({ cls: 'pl-period-plan-col' });
  const reviewCol = layout.createDiv({ cls: 'pl-period-review-col' });

  renderMonthPlan(planCol, range, scoped, ctx);

  renderTaskSection(planCol, carryOver, ctx, {
    title: t('往期结转', 'Carried over'),
    icon: 'history',
    badge: t(`${carryOver.length} 条未完成`, `${carryOver.length} open`),
    note: t(
      '到期日早于本周期、至今仍未完成的需求。点日期可改期到本周期，或用 ⋯ 回到未排期 / 删除。',
      'Open tasks dated before this period. Click a date to reschedule into the quarter, or use ⋯ to clear / delete.',
    ),
    variant: 'details',
    open: carryOver.length > 0 && carryOver.length <= 5,
    showProject: ctx.projectFilter === ALL_PROJECTS,
    className: 'pl-carryover',
  });

  renderUnscheduledPanel(planCol, summary.unscheduled, ctx, {
    defaultDate,
    hint: hasPeriodTasks
      ? t('展开后点日期排入本季', 'Expand and click a date to schedule it')
      : t('点日期排入本季', 'Click a date to schedule it'),
    open: !hasPeriodTasks,
  });

  renderProjectStats(
    reviewCol,
    buildProjectPeriodStats(requirements, summary, range),
    ctx,
  );
  renderReviewPanel(
    reviewCol,
    summary,
    ctx,
    t('本季已完成', 'Completed this quarter'),
  );
}
