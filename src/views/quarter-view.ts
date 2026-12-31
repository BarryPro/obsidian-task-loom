import { t } from '../i18n.ts';
import {
  buildPeriodSummary,
  formatPeriodLabel,
  periodMatrixTasks,
  quarterRange,
} from '../period.ts';
import {
  createIconButton,
  renderEmpty,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';
import {
  renderPeriodSummary,
  renderReviewPanel,
  periodScopedTasks,
} from './period-shared.ts';
import { renderQuadrantMatrix } from './quadrant-view.ts';

export function renderQuarterView(host: HTMLElement, ctx: ViewRenderContext): void {
  const root = host.createDiv({ cls: 'pl-period-view pl-quarter-view' });
  const range = quarterRange(ctx.quarterAnchor);
  const scoped = periodScopedTasks(ctx);
  const summary = buildPeriodSummary(scoped, range, ctx.today);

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
      '本季度排期 + 逾期 + 未排期需求，用四象限排序',
      'Quarter tasks, overdue carry-over and unscheduled work in four quadrants',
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

  const layout = root.createDiv({ cls: 'pl-quarter-layout' });
  const matrixCol = layout.createDiv({ cls: 'pl-quarter-matrix-col' });
  const matrixHead = matrixCol.createDiv({ cls: 'pl-section-head' });
  matrixHead.createEl('h3', {
    cls: 'pl-section-title',
    text: t('季度四象限', 'Quarter quadrants'),
  });
  matrixHead.createSpan({
    cls: 'pl-section-hint',
    text: t('拖拽卡片或用 ⋯ 调整重要 / 紧急', 'Drag or use ⋯ to adjust importance / urgency'),
  });

  const matrixTasks = periodMatrixTasks(scoped, range, ctx.today, ctx.showCompleted);
  if (matrixTasks.length === 0) {
    renderEmpty(
      matrixCol,
      'grid-2x2',
      t('本季度暂无可规划需求', 'Nothing to plan this quarter'),
      t(
        '把需求排到这个季度，或先写一条未排期需求。',
        'Schedule a requirement in this quarter or add an unscheduled one.',
      ),
    );
  } else {
    renderQuadrantMatrix(matrixCol, matrixTasks, ctx);
  }

  const reviewCol = layout.createDiv({ cls: 'pl-quarter-review-col' });
  renderReviewPanel(
    reviewCol,
    summary,
    ctx,
    t('本季度回顾', 'Quarter review'),
  );
}
