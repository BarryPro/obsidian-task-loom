import { setIcon } from 'obsidian';
import { formatShortDate } from '../dates.ts';
import { t } from '../i18n.ts';
import { isRequirement, taskMap, taskProgress } from '../parser.ts';
import {
  limitQuadrantTasks,
  QUADRANTS,
  quadrantHint,
  quadrantTitle,
  taskQuadrant,
} from '../quadrant.ts';
import type { QuadrantId } from '../quadrant.ts';
import { projectDisplayName } from '../types.ts';
import type { TaskNode } from '../types.ts';
import {
  ALL_PROJECTS,
  attachTaskContextMenu,
  canUseNativeDrag,
  createCheckButton,
  createIconButton,
  createProjectDot,
  makeDraggable,
  readDraggedTaskId,
  renderEmpty,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';
import { createPeriodDateButton, periodScopedTasks } from './period-shared.ts';

function sortMatrixTasks(a: TaskNode, b: TaskNode): number {
  const aDate = a.due ?? a.start ?? '9999-12-31';
  const bDate = b.due ?? b.start ?? '9999-12-31';
  return aDate.localeCompare(bDate)
    || a.project.localeCompare(b.project, 'zh-CN')
    || a.line - b.line;
}

export function renderMatrixView(host: HTMLElement, ctx: ViewRenderContext): void {
  const root = host.createDiv({ cls: 'pl-period-view pl-matrix-view' });
  const scoped = periodScopedTasks(ctx)
    .filter(isRequirement)
    .filter((task) => ctx.showCompleted || !task.checked);
  const toolbar = root.createDiv({ cls: 'pl-period-toolbar pl-matrix-toolbar' });
  const heading = toolbar.createDiv({ cls: 'pl-period-heading' });
  const headingIcon = heading.createSpan({ cls: 'pl-period-heading-icon' });
  setIcon(headingIcon, 'grid-2x2');
  heading.createEl('h2', {
    cls: 'pl-period-title',
    text: t('四象限', 'Quadrant matrix'),
  });
  heading.createSpan({
    cls: 'pl-period-count',
    text: t(`${scoped.length} 条需求`, `${scoped.length} requirements`),
  });
  toolbar.createSpan({
    cls: 'pl-period-hint',
    text: canUseNativeDrag()
      ? t('拖拽卡片到其他象限，或点 ⋯ 分类', 'Drag cards between quadrants, or use ⋯ to classify')
      : ctx.touchDragEnabled
        ? t('长按卡片拖到其他象限，或用 ⋯ 菜单分类', 'Hold and drag cards, or use ⋯ to classify')
        : t('点 ⋯ 菜单移动到其他象限', 'Use ⋯ to move cards between quadrants'),
  });

  if (scoped.length === 0) {
    renderEmpty(
      root,
      'grid-2x2',
      t('暂无需求任务', 'No requirement tasks yet'),
      t(
        '在项目主页写顶格的 - [ ] 需求，就会出现在四象限里。',
        'Write top-level - [ ] requirements in a project note to see them here.',
      ),
    );
    return;
  }

  renderQuadrantMatrix(root, scoped, ctx);
}

export function renderQuadrantMatrix(
  host: HTMLElement,
  tasks: TaskNode[],
  ctx: ViewRenderContext,
): void {
  const byId = taskMap(ctx.tasks);
  const grouped = new Map<QuadrantId, TaskNode[]>();
  for (const quadrant of QUADRANTS) grouped.set(quadrant, []);
  for (const task of tasks) {
    grouped.get(taskQuadrant(task, ctx.today, ctx.quadrantUrgentDays))?.push(task);
  }

  const matrix = host.createDiv({ cls: 'pl-q-matrix' });
  for (const quadrant of QUADRANTS) {
    const quadrantTasks = (grouped.get(quadrant) ?? []).slice().sort(sortMatrixTasks);
    const expanded = ctx.expandedQuadrants.has(quadrant);
    const { visible, hiddenCount } = limitQuadrantTasks(
      quadrantTasks,
      ctx.quadrantMaxItems,
      expanded,
    );
    const showAll = expanded && hiddenCount > 0;
    const card = matrix.createDiv({
      cls: `pl-q-card pl-q-${quadrant}${quadrantTasks.length === 0 ? ' is-empty' : ''}${showAll ? ' is-expanded' : ''}`,
      attr: {
        'data-quadrant': quadrant,
        'aria-label': quadrantTitle(quadrant, ctx.chinese),
      },
    });
    bindQuadrantDrop(card, quadrant, ctx);

    const head = card.createDiv({ cls: 'pl-q-head' });
    const titleRow = head.createDiv({ cls: 'pl-q-title-row' });
    titleRow.createSpan({ cls: 'pl-q-dot' });
    titleRow.createSpan({
      cls: 'pl-q-title',
      text: quadrantTitle(quadrant, ctx.chinese),
    });
    titleRow.createSpan({
      cls: 'pl-q-count',
      text: String(quadrantTasks.length),
    });
    head.createSpan({
      cls: 'pl-q-hint',
      text: quadrantHint(quadrant, ctx.chinese),
    });

    const list = card.createDiv({ cls: `pl-q-list${showAll ? ' is-expanded' : ''}` });
    if (quadrantTasks.length === 0) {
      list.createDiv({
        cls: 'pl-q-empty',
        text: canUseNativeDrag()
          ? t('把任务拖到这里', 'Drop a task here')
          : ctx.touchDragEnabled
            ? t('长按任务拖到这里', 'Hold and drag a task here')
            : t('暂无任务', 'No tasks'),
      });
      continue;
    }
    for (const task of visible) {
      renderQuadrantItem(list, task, ctx, byId);
    }
    if (hiddenCount > 0) {
      const moreRow = card.createDiv({ cls: 'pl-q-more-row' });
      moreRow.createEl('button', {
        cls: 'pl-q-more',
        text: showAll
          ? t(
            `收起，只显示前 ${ctx.quadrantMaxItems} 条`,
            `Show first ${ctx.quadrantMaxItems} only`,
          )
          : t(
            `展开其余 ${hiddenCount} 条（共 ${quadrantTasks.length} 条）`,
            `Show ${hiddenCount} more (${quadrantTasks.length} total)`,
          ),
        attr: {
          type: 'button',
          'aria-expanded': showAll ? 'true' : 'false',
        },
      }).addEventListener('click', (event) => {
        event.stopPropagation();
        ctx.toggleQuadrantExpanded(quadrant);
      });
    }
  }
}

function bindQuadrantDrop(
  card: HTMLElement,
  quadrant: QuadrantId,
  ctx: ViewRenderContext,
): void {
  card.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    card.classList.add('is-drop-target');
  });
  card.addEventListener('dragleave', (event) => {
    if (!card.contains(event.relatedTarget as Node | null)) {
      card.classList.remove('is-drop-target');
    }
  });
  card.addEventListener('drop', (event) => {
    event.preventDefault();
    card.classList.remove('is-drop-target');
    const id = readDraggedTaskId(event);
    const task = id ? ctx.tasks.find((item) => item.id === id) : undefined;
    if (!task) return;
    if (taskQuadrant(task, ctx.today, ctx.quadrantUrgentDays) === quadrant) return;
    ctx.actions.setQuadrant(task, quadrant);
  });
}

function renderQuadrantItem(
  parent: HTMLElement,
  task: TaskNode,
  ctx: ViewRenderContext,
  byId: Map<string, TaskNode>,
): void {
  const titleText = task.displayText || t('（未命名需求）', '(Untitled requirement)');
  const item = parent.createDiv({
    cls: `pl-q-item${task.checked ? ' is-done' : ''}`,
    attr: { 'data-task-id': task.id },
  });
  makeDraggable(item, task, ctx);
  attachTaskContextMenu(item, task, ctx);

  const main = item.createDiv({ cls: 'pl-q-item-main' });
  createCheckButton(
    main,
    task.checked,
    task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
    () => ctx.actions.toggleTask(task),
    'pl-check-sm',
  );
  const title = main.createEl('button', {
    cls: 'pl-q-item-title',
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
    'pl-q-item-more',
  );

  const meta = item.createDiv({ cls: 'pl-q-item-meta' });
  if (ctx.projectFilter === ALL_PROJECTS) {
    const project = meta.createSpan({ cls: 'pl-q-project' });
    createProjectDot(project, task.project);
    project.createSpan({
      text: projectDisplayName(task.project, ctx.chinese),
    });
  }
  const progress = taskProgress(task, byId);
  if (progress.total > 0) {
    meta.createSpan({
      cls: 'pl-q-progress',
      text: `${progress.done}/${progress.total}`,
    });
  }
  if (task.dailyDate && !task.due && !task.start) {
    meta.createSpan({
      cls: 'pl-q-date-btn is-note-date',
      text: formatShortDate(task.dailyDate),
    });
  } else {
    createPeriodDateButton(meta, task, ctx);
  }
}
