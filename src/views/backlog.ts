import { t } from '../i18n.ts';
import { projectDisplayName } from '../types.ts';
import type { TaskNode } from '../types.ts';
import {
  ALL_PROJECTS,
  attachTaskContextMenu,
  createCheckButton,
  createIconButton,
  createProjectDot,
  makeDraggable,
  matchesProject,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';

export interface BacklogOptions {
  title?: string;
  hint?: string;
  emptyText?: string;
}

export function renderBacklog(
  parent: HTMLElement,
  tasks: TaskNode[],
  ctx: ViewRenderContext,
  options: BacklogOptions = {},
): HTMLElement {
  const panel = parent.createDiv({ cls: 'pl-backlog' });
  const head = panel.createDiv({ cls: 'pl-backlog-head' });
  head.createSpan({
    cls: 'pl-backlog-title',
    text: options.title ?? t('未排期', 'Unscheduled'),
  });
  head.createSpan({ cls: 'pl-badge', text: String(tasks.length) });
  if (options.hint) {
    head.createSpan({ cls: 'pl-backlog-hint', text: options.hint });
  }
  createIconButton(
    head,
    'chevron-left',
    t('收起未排期', 'Hide unscheduled'),
    () => ctx.toggleBacklog(),
    'pl-backlog-collapse',
  );

  const list = panel.createDiv({ cls: 'pl-backlog-list' });
  if (tasks.length === 0) {
    list.createDiv({
      cls: 'pl-backlog-empty',
      text: options.emptyText ?? t('没有未排期需求。', 'No unscheduled requirements.'),
    });
    return panel;
  }

  const grouped = new Map<string, TaskNode[]>();
  for (const task of tasks) {
    if (!matchesProject(task, ctx.projectFilter)) continue;
    const entries = grouped.get(task.project) ?? [];
    entries.push(task);
    grouped.set(task.project, entries);
  }

  const orderedNames: string[] = [];
  for (const project of ctx.projects) {
    if (grouped.has(project.name)) orderedNames.push(project.name);
  }
  for (const name of grouped.keys()) {
    if (!orderedNames.includes(name)) orderedNames.push(name);
  }

  const showGroupHeads = ctx.projectFilter === ALL_PROJECTS && orderedNames.length > 1;
  for (const name of orderedNames) {
    const projectTasks = (grouped.get(name) ?? [])
      .slice()
      .sort((a, b) => a.line - b.line);
    const group = list.createDiv({ cls: 'pl-backlog-group' });
    if (showGroupHeads) {
      const groupHead = group.createDiv({ cls: 'pl-backlog-group-head' });
      createProjectDot(groupHead, name);
      groupHead.createSpan({
        cls: 'pl-backlog-group-name',
        text: projectDisplayName(name, ctx.chinese),
      });
      groupHead.createSpan({
        cls: 'pl-backlog-group-count',
        text: String(projectTasks.length),
      });
    }
    for (const task of projectTasks) {
      renderBacklogRow(group, task, ctx);
    }
  }
  return panel;
}

function renderBacklogRow(
  parent: HTMLElement,
  task: TaskNode,
  ctx: ViewRenderContext,
): void {
  const titleText = task.displayText || t('（未命名需求）', '(Untitled requirement)');
  const row = parent.createDiv({
    cls: 'pl-row',
    attr: {
      'data-task-id': task.id,
      role: 'listitem',
      title: `${projectDisplayName(task.project, ctx.chinese)} · ${titleText}`,
    },
  });
  makeDraggable(row, task, ctx);
  attachTaskContextMenu(row, task, ctx);

  createCheckButton(
    row,
    task.checked,
    task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
    () => ctx.actions.toggleTask(task),
    'pl-check-sm',
  );

  const title = row.createEl('button', {
    cls: 'pl-row-title',
    text: titleText,
    attr: { type: 'button', title: titleText },
  });
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openTask(task, event);
  });

  createIconButton(
    row,
    'calendar',
    t('安排日期', 'Schedule date'),
    () => ctx.actions.openDatePicker(task),
    'pl-row-schedule',
  );
  createIconButton(
    row,
    'ellipsis',
    t('更多操作', 'More actions'),
    (event) => ctx.actions.openMenu(event, task),
    'pl-row-more',
  );
}
