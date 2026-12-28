import type { App } from 'obsidian';
import { setIcon } from 'obsidian';
import { formatLongDate, formatShortDate } from '../dates.ts';
import { t } from '../i18n.ts';
import type { BoardBucket, ProjectInfo, TaskNode } from '../types.ts';

export const ALL_PROJECTS = '__all__';
export const TASK_MIME = 'application/x-task-loom-task';

export interface ViewActions {
  toggleTask(task: TaskNode): void;
  openDatePicker(task: TaskNode): void;
  clearDue(task: TaskNode): void;
  openTask(task: TaskNode): void;
  openMenu(event: MouseEvent, task: TaskNode): void;
  openProject(project: ProjectInfo): void;
  setDue(task: TaskNode, iso: string): void;
  moveToBucket(task: TaskNode, bucket: BoardBucket): void;
}

export interface ViewRenderContext {
  app: App;
  tasks: TaskNode[];
  projects: ProjectInfo[];
  projectFilter: string;
  showCompleted: boolean;
  today: string;
  chinese: boolean;
  collapsedIds: Set<string>;
  calendarMonth: string;
  timelineOffsetWeeks: number;
  actions: ViewActions;
  toggleCollapsed(id: string): void;
  setCalendarMonth(monthIso: string): void;
  setTimelineOffset(weeks: number): void;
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

export function createDateChip(
  parent: HTMLElement,
  task: TaskNode,
  today: string,
  chinese: boolean,
  onSchedule: () => void,
  compact = false,
): HTMLButtonElement {
  const classes = ['pl-date-chip'];
  if (!task.due) classes.push('is-empty');
  if (task.due && task.due < today && !task.checked) classes.push('is-overdue');
  if (compact) classes.push('is-compact');

  const text = task.due
    ? `📅 ${formatShortDate(task.due)}`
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
  button.createSpan({ text });
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onSchedule();
  });
  return button;
}

export function makeDraggable(element: HTMLElement, task: TaskNode): void {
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

export function readDraggedTaskId(event: DragEvent): string | null {
  if (!event.dataTransfer) return null;
  return event.dataTransfer.getData(TASK_MIME)
    || event.dataTransfer.getData('text/plain')
    || null;
}

export function createTaskChip(
  parent: HTMLElement,
  task: TaskNode,
  ctx: ViewRenderContext,
  options: { hideDate?: boolean; className?: string } = {},
): HTMLElement {
  const classes = ['pl-chip', accentClass(task.project)];
  if (task.checked) classes.push('is-done');
  if (options.className) classes.push(options.className);
  const chip = parent.createDiv({ cls: classes.join(' ') });
  makeDraggable(chip, task);

  createCheckButton(
    chip,
    task.checked,
    task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
    () => ctx.actions.toggleTask(task),
    'pl-check-sm',
  );

  const title = chip.createEl('button', {
    cls: 'pl-chip-title',
    text: task.displayText || t('（未命名需求）', '(Untitled requirement)'),
    attr: {
      type: 'button',
      title: task.displayText || t('（未命名需求）', '(Untitled requirement)'),
    },
  });
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openTask(task);
  });

  if (!options.hideDate) {
    createDateChip(
      chip,
      task,
      ctx.today,
      ctx.chinese,
      () => ctx.actions.openDatePicker(task),
      true,
    );
  }

  createIconButton(
    chip,
    'ellipsis',
    t('更多操作', 'More actions'),
    (event) => ctx.actions.openMenu(event, task),
    'pl-chip-more',
  );

  return chip;
}

export function addProgress(
  parent: HTMLElement,
  done: number,
  total: number,
): HTMLElement | null {
  if (total <= 0) return null;
  const wrap = parent.createDiv({ cls: 'pl-progress-wrap' });
  const bar = wrap.createEl('progress', {
    cls: 'pl-progress',
    attr: {
      value: String(done),
      max: String(total),
      'aria-label': t(`已完成 ${done}/${total} 项`, `${done}/${total} completed`),
    },
  });
  bar.value = done;
  bar.max = total;
  wrap.createSpan({
    cls: 'pl-progress-label',
    text: `${done}/${total}`,
  });
  return wrap;
}

export function renderEmpty(
  parent: HTMLElement,
  title: string,
  description: string,
): void {
  const empty = parent.createDiv({ cls: 'pl-empty' });
  empty.createDiv({ cls: 'pl-empty-title', text: title });
  empty.createDiv({ cls: 'pl-empty-desc', text: description });
}
