import {
  addDays,
  boardBucket,
  endOfWeek,
  startOfWeek,
} from '../dates.ts';
import { t } from '../i18n.ts';
import { isRequirement, taskMap, taskProgress } from '../parser.ts';
import type { BoardBucket, TaskNode } from '../types.ts';
import {
  ALL_PROJECTS,
  accentClass,
  addProgress,
  createCheckButton,
  createDateChip,
  createIconButton,
  makeDraggable,
  matchesProject,
  readDraggedTaskId,
  renderEmpty,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';

const BUCKETS: BoardBucket[] = [
  'overdue',
  'today',
  'tomorrow',
  'this-week',
  'later',
  'no-date',
  'done',
];

function bucketLabel(bucket: BoardBucket): string {
  switch (bucket) {
    case 'overdue':
      return t('已逾期', 'Overdue');
    case 'today':
      return t('今天', 'Today');
    case 'tomorrow':
      return t('明天', 'Tomorrow');
    case 'this-week':
      return t('本周', 'This week');
    case 'later':
      return t('以后', 'Later');
    case 'no-date':
      return t('未排期', 'Unscheduled');
    case 'done':
      return t('已完成', 'Done');
  }
}

function bucketSubLabel(bucket: BoardBucket, today: string): string {
  switch (bucket) {
    case 'today':
      return today.slice(5);
    case 'tomorrow':
      return addDays(today, 1).slice(5);
    case 'this-week':
      return t(`至 ${endOfWeek(today).slice(5)}`, `until ${endOfWeek(today).slice(5)}`);
    case 'later':
      return t(`从 ${startOfWeek(addDays(today, 7)).slice(5)}`, `from ${startOfWeek(addDays(today, 7)).slice(5)}`);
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
    renderEmpty(
      host,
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
    grouped.get(boardBucket(task, ctx.today))?.push(task);
  }

  const doneTotal = requirements.filter((task) => task.checked).length;
  const board = host.createDiv({ cls: 'pl-board' });

  for (const bucket of BUCKETS) {
    const cards = grouped.get(bucket) ?? [];
    const column = board.createDiv({
      cls: `pl-board-col pl-bucket-${bucket}`,
      attr: { 'data-bucket': bucket },
    });
    const header = column.createDiv({ cls: 'pl-board-col-head' });
    const titleRow = header.createDiv({ cls: 'pl-board-col-title-row' });
    titleRow.createSpan({ cls: 'pl-board-col-title', text: bucketLabel(bucket) });
    const count = bucket === 'done' && !ctx.showCompleted ? doneTotal : cards.length;
    titleRow.createSpan({ cls: 'pl-board-col-count', text: String(count) });
    header.createSpan({ cls: 'pl-board-col-sub', text: bucketSubLabel(bucket, ctx.today) });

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
          `已完成 ${doneTotal} 条，打开“显示已完成”查看`,
          `${doneTotal} completed. Turn on Show completed to view.`,
        );
      } else if (bucket !== 'overdue' && bucket !== 'done') {
        emptyText = t('拖到这里排期', 'Drop here to schedule');
      }
      cardsEl.createDiv({ cls: 'pl-board-empty', text: emptyText });
    } else {
      for (const task of cards) renderBoardCard(cardsEl, task, byId, ctx);
    }
  }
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
  makeDraggable(card, task);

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
    ctx.actions.openTask(task);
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
    meta.createSpan({ cls: 'pl-card-project', text: task.project });
  }
  if (task.section) {
    meta.createSpan({ cls: 'pl-card-section', text: task.section });
  }

  const footer = card.createDiv({ cls: 'pl-card-footer' });
  createDateChip(
    footer,
    task,
    ctx.today,
    ctx.chinese,
    () => ctx.actions.openDatePicker(task),
    true,
  );

  const progress = taskProgress(task, byId);
  if (progress.total > 0) {
    addProgress(footer, progress.done, progress.total);
  }
}
