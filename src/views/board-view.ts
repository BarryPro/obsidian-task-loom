import {
  addDays,
  boardBucket,
  laterBucketStart,
  thisWeekCutoff,
} from '../dates.ts';
import { BOARD_BUCKETS, boardBucketLabel } from '../board.ts';
import { t } from '../i18n.ts';
import { isRequirement, taskMap, taskProgress } from '../parser.ts';
import { projectDisplayName } from '../types.ts';
import type { BoardBucket, TaskNode, ThisWeekMode } from '../types.ts';
import {
  ALL_PROJECTS,
  accentClass,
  addProgress,
  attachTaskContextMenu,
  canUseNativeDrag,
  createCheckButton,
  createDateChip,
  createIconButton,
  createProjectDot,
  makeDraggable,
  matchesProject,
  readDraggedTaskId,
  renderEmpty,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';

const BUCKETS = BOARD_BUCKETS;

const COMPACT_BUCKETS: BoardBucket[] = [
  'today',
  'tomorrow',
  'this-week',
  'overdue',
  'later',
  'no-date',
  'done',
];

function bucketSubLabel(
  bucket: BoardBucket,
  today: string,
  thisWeekMode: ThisWeekMode,
): string {
  switch (bucket) {
    case 'today':
      return today.slice(5);
    case 'tomorrow':
      return addDays(today, 1).slice(5);
    case 'this-week':
      return t(
        `至 ${thisWeekCutoff(today, thisWeekMode).slice(5)}`,
        `until ${thisWeekCutoff(today, thisWeekMode).slice(5)}`,
      );
    case 'later':
      return t(
        `从 ${laterBucketStart(today, thisWeekMode).slice(5)}`,
        `from ${laterBucketStart(today, thisWeekMode).slice(5)}`,
      );
    case 'overdue':
      return t('早于今天', 'Before today');
    case 'no-date':
      return t('拖入以清除日期', 'Drop to clear date');
    case 'done':
      return t('勾选后归档', 'Checked tasks');
  }
}

export function renderBoardView(host: HTMLElement, ctx: ViewRenderContext): void {
  const scoped = ctx.tasks.filter((task) => matchesProject(task, ctx.projectFilter));
  const byId = taskMap(scoped);
  const requirements = scoped.filter(isRequirement);

  if (requirements.length === 0) {
    const empty = host.createDiv({ cls: 'pl-board-empty-host' });
    renderEmpty(
      empty,
      'layout-grid',
      t('暂无需求任务', 'No requirement tasks yet'),
      t(
        '在项目主页写顶格的 - [ ] 需求，checklist 缩进写在需求下面。',
        'Write top-level - [ ] requirements in the project note and indent checklists below.',
      ),
    );
    return;
  }

  const visible = requirements.filter((task) => ctx.showCompleted || !task.checked);
  const grouped = new Map<BoardBucket, TaskNode[]>();
  for (const bucket of BUCKETS) grouped.set(bucket, []);
  for (const task of visible) {
    grouped.get(boardBucket(task, ctx.today, ctx.thisWeekMode))?.push(task);
  }

  const doneTotal = requirements.filter((task) => task.checked).length;
  const view = host.createDiv({ cls: 'pl-board-view' });
  const buckets = ctx.isCompactPane ? COMPACT_BUCKETS : BUCKETS;
  const jump = ctx.isCompactPane
    ? view.createDiv({
      cls: 'pl-board-jump',
      attr: { role: 'group', 'aria-label': t('按状态跳转', 'Jump to status') },
    })
    : null;
  const board = view.createDiv({ cls: 'pl-board' });

  for (const bucket of buckets) {
    const cards = grouped.get(bucket) ?? [];
    const hideWhenEmpty = cards.length === 0 && (bucket !== 'done' || doneTotal === 0);
    const column = board.createDiv({
      cls: `pl-board-col pl-bucket-${bucket}${cards.length === 0 ? ' is-empty' : ''}${hideWhenEmpty ? ' is-empty-blank' : ''}`,
      attr: { 'data-bucket': bucket },
    });
    const header = column.createDiv({ cls: 'pl-board-col-head' });
    const titleRow = header.createDiv({ cls: 'pl-board-col-title-row' });
    titleRow.createSpan({ cls: 'pl-col-dot' });
    titleRow.createSpan({
      cls: 'pl-board-col-title',
      text: boardBucketLabel(bucket, ctx.boardLabels, ctx.chinese),
    });
    const count = bucket === 'done' && !ctx.showCompleted ? doneTotal : cards.length;
    titleRow.createSpan({ cls: 'pl-board-col-count', text: String(count) });
    header.createSpan({
      cls: 'pl-board-col-sub',
      text: bucketSubLabel(bucket, ctx.today, ctx.thisWeekMode),
    });

    if (bucket !== 'overdue') {
      column.addEventListener('dragover', (event) => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
        column.classList.add('is-drop-target');
      });
      column.addEventListener('dragleave', (event) => {
        if (!column.contains(event.relatedTarget as Node | null)) {
          column.classList.remove('is-drop-target');
        }
      });
      column.addEventListener('drop', (event) => {
        event.preventDefault();
        column.classList.remove('is-drop-target');
        const id = readDraggedTaskId(event);
        const task = id ? byId.get(id) : undefined;
        if (task) ctx.actions.moveToBucket(task, bucket);
      });
    }

    const cardsEl = column.createDiv({ cls: 'pl-board-cards' });
    if (cards.length === 0) {
      let emptyText = t('暂无任务', 'No tasks');
      if (bucket === 'done' && !ctx.showCompleted && doneTotal > 0) {
        emptyText = t(
          `已完成 ${doneTotal} 条，打开上方“已完成”开关查看`,
          `${doneTotal} completed. Turn on Show completed to view.`,
        );
      } else if (bucket !== 'overdue' && bucket !== 'done' && cards.length === 0) {
        emptyText = canUseNativeDrag()
          ? t('拖到这里排期', 'Drop here to schedule')
          : ctx.touchDragEnabled
            ? t('长按卡片拖到这里', 'Hold and drag a card here')
            : t('从卡片菜单移入', 'Move here from a card menu');
      }
      cardsEl.createDiv({ cls: 'pl-board-empty', text: emptyText });
    } else {
      for (const task of cards) renderBoardCard(cardsEl, task, byId, ctx);
    }
  }

  if (jump) bindBucketJump(jump, board, buckets, grouped, doneTotal, ctx);
}

function bindBucketJump(
  jump: HTMLElement,
  board: HTMLElement,
  buckets: BoardBucket[],
  grouped: Map<BoardBucket, TaskNode[]>,
  doneTotal: number,
  ctx: ViewRenderContext,
): void {
  const buttons = new Map<BoardBucket, HTMLButtonElement>();
  const verticalScroll = (): boolean => getComputedStyle(board).flexDirection === 'column';
  const setActive = (bucket: BoardBucket): void => {
    for (const [key, button] of buttons) {
      const active = key === bucket;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  };
  const columnFor = (bucket: BoardBucket): HTMLElement | null =>
    board.querySelector<HTMLElement>(`.pl-board-col[data-bucket="${bucket}"]`);
  const isVisible = (el: HTMLElement): boolean =>
    el.getClientRects().length > 0 && el.getBoundingClientRect().height > 0;
  const revealButton = (button: HTMLElement): void => {
    const buttonRect = button.getBoundingClientRect();
    const jumpRect = jump.getBoundingClientRect();
    const margin = 16;
    if (buttonRect.left >= jumpRect.left + margin && buttonRect.right <= jumpRect.right - margin) {
      return;
    }
    jump.scrollTo({
      left: jump.scrollLeft + (buttonRect.left - jumpRect.left)
        - (jump.clientWidth - buttonRect.width) / 2,
      behavior: 'smooth',
    });
  };
  let lastActive: BoardBucket | null = null;
  const updateActive = (): void => {
    const boardRect = board.getBoundingClientRect();
    const vertical = verticalScroll();
    const padding = Number.parseFloat(
      getComputedStyle(board)[vertical ? 'paddingTop' : 'paddingLeft'],
    ) || 0;
    let active: BoardBucket | null = null;
    if (vertical) {
      const threshold = boardRect.top + padding + 12;
      for (const bucket of buckets) {
        const column = columnFor(bucket);
        if (!column || !isVisible(column)) continue;
        if (column.getBoundingClientRect().top <= threshold) active = bucket;
      }
      if (!active) {
        for (const bucket of buckets) {
          const column = columnFor(bucket);
          if (column && isVisible(column)) {
            active = bucket;
            break;
          }
        }
      }
      if (board.scrollTop + board.clientHeight >= board.scrollHeight - 2) {
        for (const bucket of buckets) {
          const column = columnFor(bucket);
          if (!column || !isVisible(column)) continue;
          if (column.getBoundingClientRect().bottom > boardRect.top + padding + 1) {
            active = bucket;
          }
        }
      }
    } else {
      let closestDistance = Number.POSITIVE_INFINITY;
      for (const bucket of buckets) {
        const column = columnFor(bucket);
        if (!column || !isVisible(column)) continue;
        const distance = Math.abs(column.getBoundingClientRect().left - boardRect.left - padding);
        if (distance < closestDistance) {
          active = bucket;
          closestDistance = distance;
        }
      }
    }
    if (active && active !== lastActive) {
      lastActive = active;
      setActive(active);
      const button = buttons.get(active);
      if (button) revealButton(button);
    }
  };

  for (const bucket of buckets) {
    const count = bucket === 'done' && !ctx.showCompleted
      ? doneTotal
      : grouped.get(bucket)?.length ?? 0;
    const button = jump.createEl('button', {
      cls: `pl-board-jump-btn pl-bucket-${bucket}`,
      attr: { type: 'button', 'aria-pressed': 'false' },
    });
    button.createSpan({
      text: boardBucketLabel(bucket, ctx.boardLabels, ctx.chinese),
    });
    button.createSpan({ cls: 'pl-board-jump-count', text: String(count) });
    if (count === 0) {
      button.disabled = true;
      button.classList.add('is-empty');
    }
    button.addEventListener('click', () => {
      const column = columnFor(bucket);
      if (!column || !isVisible(column)) return;
      setActive(bucket);
      const boardRect = board.getBoundingClientRect();
      const columnRect = column.getBoundingClientRect();
      if (verticalScroll()) {
        const padding = Number.parseFloat(getComputedStyle(board).paddingTop) || 0;
        const top = board.scrollTop + (columnRect.top - boardRect.top) - padding;
        board.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      } else {
        const padding = Number.parseFloat(getComputedStyle(board).paddingLeft) || 0;
        const left = board.scrollLeft + (columnRect.left - boardRect.left) - padding;
        board.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
      }
      const buttonRect = button.getBoundingClientRect();
      const jumpRect = jump.getBoundingClientRect();
      jump.scrollTo({
        left: jump.scrollLeft + (buttonRect.left - jumpRect.left)
          - (jump.clientWidth - buttonRect.width) / 2,
        behavior: 'smooth',
      });
    });
    buttons.set(bucket, button);
  }

  const firstBucket = buckets[0];
  if (!firstBucket) return;
  updateActive();
  let frame: number | null = null;
  board.addEventListener('scroll', () => {
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(() => {
      frame = null;
      if (!board.isConnected) return;
      updateActive();
    });
  }, { passive: true });
}

function renderBoardCard(
  parent: HTMLElement,
  task: TaskNode,
  byId: Map<string, TaskNode>,
  ctx: ViewRenderContext,
): void {
  const card = parent.createDiv({
    cls: `pl-card ${accentClass(task.project)} ${task.checked ? 'is-done' : ''}`.trim(),
    attr: { 'data-task-id': task.id },
  });
  makeDraggable(card, task, ctx);
  attachTaskContextMenu(card, task, ctx);

  const top = card.createDiv({ cls: 'pl-card-top' });
  createCheckButton(
    top,
    task.checked,
    task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
    () => ctx.actions.toggleTask(task),
    'pl-check-sm',
  );
  const titleText = task.displayText || t('（未命名需求）', '(Untitled requirement)');
  const title = top.createEl('button', {
    cls: 'pl-card-title',
    text: titleText,
    attr: { type: 'button', title: titleText },
  });
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openTask(task, event);
  });
  createIconButton(
    top,
    'ellipsis',
    t('更多操作', 'More actions'),
    (event) => ctx.actions.openMenu(event, task),
    'pl-card-more',
  );

  const meta = card.createDiv({ cls: 'pl-card-meta' });
  if (ctx.projectFilter === ALL_PROJECTS) {
    const project = meta.createSpan({ cls: 'pl-card-project' });
    createProjectDot(project, task.project);
    project.createSpan({ text: projectDisplayName(task.project, ctx.chinese) });
  }
  if (task.section) {
    meta.createSpan({ cls: 'pl-card-section', text: task.section });
  }

  const footer = card.createDiv({ cls: 'pl-card-footer' });
  createDateChip(
    footer,
    task,
    ctx,
    { compact: true },
  );

  const progress = taskProgress(task, byId);
  if (progress.total > 0) {
    addProgress(footer, progress.done, progress.total);
  }
}
