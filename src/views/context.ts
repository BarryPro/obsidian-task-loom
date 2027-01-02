import type { App } from 'obsidian';
import { setIcon } from 'obsidian';
import { boardBucketLabel } from '../board.ts';
import {
  addDays,
  boardBucket,
  diffDays,
  formatLongDate,
  formatShortDate,
} from '../dates.ts';
import { t } from '../i18n.ts';
import { quadrantTitle } from '../quadrant.ts';
import type { QuadrantId } from '../quadrant.ts';
import type {
  BoardBucket,
  CalendarMode,
  ProjectInfo,
  TaskNode,
  ThisWeekMode,
} from '../types.ts';
import type { YearScope } from '../period.ts';
import { taskDateRange } from './timeline-model.ts';
import { attachTouchLongPressDrag, isTouchDragActive } from './touch-drag.ts';

export const ALL_PROJECTS = '__all__';
export const TASK_MIME = 'application/x-task-loom-task';
export const TASK_OFFSET_MIME = 'application/x-task-loom-offset';

export interface InlineCreateDraft {
  start: string;
  end: string;
  title: string;
}

export interface ViewActions {
  toggleTask(task: TaskNode): void;
  openDatePicker(task: TaskNode): void;
  openDatePickerAt(task: TaskNode, iso: string): void;
  openSchedulePicker(dateIso: string, candidates: TaskNode[]): void;
  clearDue(task: TaskNode): void;
  openTask(task: TaskNode, event?: MouseEvent): void;
  openMenu(event: MouseEvent, task: TaskNode): void;
  openProject(project: ProjectInfo, event?: MouseEvent): void;
  setDue(task: TaskNode, iso: string): void;
  setDateRange(task: TaskNode, startDate: string, endDate: string): void;
  moveToBucket(task: TaskNode, bucket: BoardBucket): void;
  openCreateTask(start: string, end: string): void;
  setQuadrant(task: TaskNode, quadrant: QuadrantId): void;
  clearQuadrant(task: TaskNode): void;
  openQuarter(iso: string): void;
  openMonth(iso: string): void;
}

export interface ViewRenderContext {
  app: App;
  tasks: TaskNode[];
  projects: ProjectInfo[];
  projectFilter: string;
  showCompleted: boolean;
  showBacklog: boolean;
  isCompactPane: boolean;
  touchDragEnabled: boolean;
  today: string;
  chinese: boolean;
  thisWeekMode: ThisWeekMode;
  quadrantUrgentDays: number;
  quadrantMaxItems: number;
  expandedQuadrants: Set<QuadrantId>;
  boardLabels: Partial<Record<BoardBucket, string>>;
  collapsedIds: Set<string>;
  calendarMonth: string;
  calendarMode: CalendarMode;
  calendarAnchor: string;
  calendarHideCompleted: boolean;
  selectedDate: string;
  calendarScrollTop: number;
  timelineOffsetWeeks: number;
  timelineWeeks: number;
  quarterAnchor: string;
  yearAnchor: string;
  yearScope: YearScope;
  inlineCreate: InlineCreateDraft | null;
  actions: ViewActions;
  startInlineCreate(start: string, end: string): void;
  cancelInlineCreate(): void;
  updateInlineCreateTitle(title: string): void;
  submitInlineCreate(start: string, end: string, title: string): void;
  editInlineCreate(start: string, end: string, title: string): void;
  toggleCollapsed(id: string): void;
  toggleQuadrantExpanded(quadrant: QuadrantId): void;
  toggleBacklog(): void;
  setCalendarMode(mode: CalendarMode): void;
  shiftCalendar(delta: number): void;
  goCalendarToday(): void;
  selectDate(iso: string): void;
  registerCalendarDayClick(iso: string): boolean;
  setCalendarScrollTop(top: number): void;
  setTimelineOffset(weeks: number): void;
  setQuarterAnchor(iso: string): void;
  setYearAnchor(iso: string): void;
  setYearScope(scope: YearScope): void;
}

export interface DateChipOptions {
  compact?: boolean;
  iconOnly?: boolean;
  className?: string;
}

export function matchesProject(task: TaskNode, filter: string): boolean {
  return filter === ALL_PROJECTS || task.project === filter;
}

export function accentClass(project: string): string {
  let hash = 0;
  for (let i = 0; i < project.length; i += 1) {
    hash = (hash * 31 + project.charCodeAt(i)) | 0;
  }
  return `pl-accent-${Math.abs(hash) % 6}`;
}

export function createProjectDot(
  parent: HTMLElement,
  project: string,
  extraClass = '',
): HTMLSpanElement {
  return parent.createSpan({
    cls: `pl-project-dot ${accentClass(project)} ${extraClass}`.trim(),
  });
}

export function createCheckButton(
  parent: HTMLElement,
  checked: boolean,
  label: string,
  onClick: () => void,
  extraClass = '',
): HTMLButtonElement {
  const button = parent.createEl('button', {
    cls: `pl-check ${checked ? 'is-checked' : ''} ${extraClass}`.trim(),
    attr: {
      type: 'button',
      role: 'checkbox',
      'aria-checked': String(checked),
      'aria-label': label,
      title: label,
    },
  });
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick();
  });
  return button;
}

export function createIconButton(
  parent: HTMLElement,
  icon: string,
  label: string,
  onClick: (event: MouseEvent) => void,
  extraClass = '',
): HTMLButtonElement {
  const button = parent.createEl('button', {
    cls: `pl-icon-btn ${extraClass}`.trim(),
    attr: {
      type: 'button',
      'aria-label': label,
      title: label,
    },
  });
  setIcon(button, icon);
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick(event);
  });
  return button;
}

function createDateIcon(parent: HTMLElement, icon: string): HTMLSpanElement {
  const iconEl = parent.createSpan({ cls: 'pl-date-icon' });
  setIcon(iconEl, icon);
  return iconEl;
}

export function createDateChip(
  parent: HTMLElement,
  task: TaskNode,
  ctx: ViewRenderContext,
  options: DateChipOptions = {},
): HTMLButtonElement {
  const classes = ['pl-date-chip'];
  if (!task.due) classes.push('is-empty');
  if (task.due && task.due < ctx.today && !task.checked) classes.push('is-overdue');
  if (task.due && task.due === ctx.today && !task.checked) classes.push('is-today');
  if (options.compact) classes.push('is-compact');
  if (options.className) classes.push(options.className);

  if (!task.due && options.iconOnly) {
    const label = t('安排日期', 'Schedule date');
    const button = parent.createEl('button', {
      cls: 'pl-schedule-btn',
      attr: {
        type: 'button',
        title: label,
        'aria-label': label,
      },
    });
    createDateIcon(button, 'calendar');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      ctx.actions.openDatePicker(task);
    });
    return button;
  }

  const text = task.due
    ? formatShortDate(task.due)
    : `＋ ${t('排期', 'Schedule')}`;
  const label = task.due
    ? t(`计划日期：${formatLongDate(task.due, true)}`, `Scheduled: ${formatLongDate(task.due, false)}`)
    : t('安排日期', 'Schedule date');

  const button = parent.createEl('button', {
    cls: classes.join(' '),
    attr: {
      type: 'button',
      title: label,
      'aria-label': label,
    },
  });
  if (task.due) {
    createDateIcon(button, 'calendar');
  }
  button.createSpan({ text });
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openDatePicker(task);
  });
  return button;
}

export function canUseNativeDrag(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

export function moveTaskToDate(
  task: TaskNode,
  iso: string,
  ctx: ViewRenderContext,
  offsetDays = 0,
): void {
  const range = taskDateRange(task);
  if (range && range.start !== range.end) {
    const duration = Math.max(0, diffDays(range.start, range.end));
    const newStart = addDays(iso, -offsetDays);
    const newEnd = addDays(newStart, duration);
    if (newStart !== range.start || newEnd !== range.end) {
      ctx.actions.setDateRange(task, newStart, newEnd);
    }
    return;
  }
  const target = addDays(iso, -offsetDays);
  if (task.due !== target || task.start !== null) {
    ctx.actions.setDue(task, target);
  }
}

export function makeDraggable(
  element: HTMLElement,
  task: TaskNode,
  ctx: ViewRenderContext,
): void {
  if (canUseNativeDrag()) {
    element.draggable = true;
    element.addEventListener('dragstart', (event) => {
      if (!event.dataTransfer) return;
      event.dataTransfer.setData(TASK_MIME, task.id);
      event.dataTransfer.setData('text/plain', task.id);
      event.dataTransfer.effectAllowed = 'move';
      element.classList.add('is-dragging');
    });
    element.addEventListener('dragend', () => {
      element.classList.remove('is-dragging');
    });
  }
  if (!ctx.touchDragEnabled) return;
  const title = task.displayText || t('（未命名需求）', '(Untitled requirement)');
  const currentBucket = boardBucket(task, ctx.today, ctx.thisWeekMode);
  attachTouchLongPressDrag(element, {
    title,
    hint: t('拖到日期或状态列', 'Drag to a date or column'),
    dateHint: (iso) => t(`改到 ${formatShortDate(iso)}`, `Move to ${formatShortDate(iso)}`),
    bucketHint: (bucket) => t(
      `移到${boardBucketLabel(bucket, ctx.boardLabels, ctx.chinese)}`,
      `Move to ${boardBucketLabel(bucket, ctx.boardLabels, ctx.chinese)}`,
    ),
    quadrantHint: (quadrant) => t(
      `移到「${quadrantTitle(quadrant, true)}」`,
      `Move to "${quadrantTitle(quadrant, false)}"`,
    ),
    onDropDate: (iso) => moveTaskToDate(task, iso, ctx),
    onDropBucket: (bucket) => {
      if (bucket === currentBucket) return;
      ctx.actions.moveToBucket(task, bucket);
    },
    onDropQuadrant: (quadrant) => {
      ctx.actions.setQuadrant(task, quadrant);
    },
  });
}

export function readDraggedTaskId(event: DragEvent): string | null {
  if (!event.dataTransfer) return null;
  return event.dataTransfer.getData(TASK_MIME)
    || event.dataTransfer.getData('text/plain')
    || null;
}

export function attachTaskContextMenu(
  element: HTMLElement,
  task: TaskNode,
  ctx: ViewRenderContext,
): void {
  element.addEventListener('contextmenu', (event) => {
    if (isTouchDragActive()) return;
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    ctx.actions.openMenu(event, task);
  });
}

export function createTaskChip(
  parent: HTMLElement,
  task: TaskNode,
  ctx: ViewRenderContext,
  options: { hideDate?: boolean; hideMore?: boolean; className?: string } = {},
): HTMLElement {
  const classes = ['pl-chip', accentClass(task.project)];
  if (task.checked) classes.push('is-done');
  if (options.className) classes.push(options.className);
  const chip = parent.createDiv({
    cls: classes.join(' '),
    attr: { 'data-task-id': task.id },
  });
  makeDraggable(chip, task, ctx);
  attachTaskContextMenu(chip, task, ctx);

  const titleText = task.displayText || t('（未命名需求）', '(Untitled requirement)');
  createCheckButton(
    chip,
    task.checked,
    task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
    () => ctx.actions.toggleTask(task),
    'pl-check-sm',
  );

  const title = chip.createEl('button', {
    cls: 'pl-chip-title',
    text: titleText,
    attr: { type: 'button', title: titleText },
  });
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openTask(task, event);
  });

  if (!options.hideDate) {
    createDateChip(chip, task, ctx, { compact: true });
  }

  if (!options.hideMore) {
    createIconButton(
      chip,
      'ellipsis',
      t('更多操作', 'More actions'),
      (event) => ctx.actions.openMenu(event, task),
      'pl-chip-more',
    );
  }

  return chip;
}

export function addProgress(
  parent: HTMLElement,
  done: number,
  total: number,
): HTMLElement | null {
  if (total <= 0) return null;
  const wrap = parent.createSpan({ cls: 'pl-progress-wrap' });
  const track = wrap.createSpan({ cls: 'pl-progress-track' });
  const bar = track.createSpan({ cls: 'pl-progress-bar' });
  bar.style.width = `${Math.round((done / total) * 100)}%`;
  wrap.createSpan({
    cls: 'pl-progress-label',
    text: `${done}/${total}`,
  });
  wrap.setAttr('aria-label', t(`已完成 ${done}/${total} 项`, `${done}/${total} completed`));
  wrap.setAttr('title', t(`已完成 ${done}/${total} 项`, `${done}/${total} completed`));
  return wrap;
}

export function renderEmpty(
  parent: HTMLElement,
  icon: string,
  title: string,
  description: string,
): void {
  const empty = parent.createDiv({ cls: 'pl-empty' });
  const iconEl = empty.createDiv({ cls: 'pl-empty-icon' });
  setIcon(iconEl, icon);
  empty.createDiv({ cls: 'pl-empty-title', text: title });
  empty.createDiv({ cls: 'pl-empty-desc', text: description });
}
