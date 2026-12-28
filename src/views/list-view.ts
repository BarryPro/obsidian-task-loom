import { t } from '../i18n.ts';
import {
  directChildren,
  descendantTasks,
  isRequirement,
  taskMap,
  taskProgress,
} from '../parser.ts';
import type { ProjectInfo, TaskNode } from '../types.ts';
import {
  ALL_PROJECTS,
  accentClass,
  addProgress,
  createCheckButton,
  createDateChip,
  createIconButton,
  matchesProject,
  renderEmpty,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';

export function renderListView(host: HTMLElement, ctx: ViewRenderContext): void {
  const scoped = ctx.tasks.filter((task) => matchesProject(task, ctx.projectFilter));
  const byId = taskMap(scoped);
  const requirements = scoped.filter(
    (task) => isRequirement(task) && (ctx.showCompleted || !task.checked),
  );

  if (requirements.length === 0) {
    renderEmpty(
      host,
      t('暂无项目任务', 'No project tasks yet'),
      t(
        '在 1-Projects 项目/<项目>/<项目>.md 里写 - [ ] 需求，并在下面缩进写 checklist。',
        'Write - [ ] Requirement in 1-Projects/<Project>/<Project>.md and indent checklists underneath.',
      ),
    );
    return;
  }

  const groups = new Map<string, TaskNode[]>();
  for (const requirement of requirements) {
    const list = groups.get(requirement.project) ?? [];
    list.push(requirement);
    groups.set(requirement.project, list);
  }

  const visited = new Set<string>();
  for (const project of ctx.projects) {
    if (ctx.projectFilter !== ALL_PROJECTS && ctx.projectFilter !== project.name) continue;
    const projectRequirements = groups.get(project.name);
    if (!projectRequirements || projectRequirements.length === 0) continue;
    renderProjectGroup(host, project, projectRequirements, byId, ctx);
    visited.add(project.name);
  }

  for (const [projectName, projectRequirements] of groups) {
    if (visited.has(projectName)) continue;
    const first = projectRequirements[0];
    renderProjectGroup(
      host,
      {
        name: projectName,
        path: first?.projectPath ?? projectName,
        homeNotePath: null,
      },
      projectRequirements,
      byId,
      ctx,
    );
  }
}

function renderProjectGroup(
  host: HTMLElement,
  project: ProjectInfo,
  requirements: TaskNode[],
  byId: Map<string, TaskNode>,
  ctx: ViewRenderContext,
): void {
  const section = host.createEl('section', {
    cls: 'pl-project',
    attr: { 'data-project': project.name },
  });
  const head = section.createDiv({ cls: 'pl-project-head' });
  head.createSpan({ cls: `pl-project-dot ${accentClass(project.name)}` });
  head.createEl('h2', { cls: 'pl-project-name', text: project.name });

  let checklistDone = 0;
  let checklistTotal = 0;
  for (const requirement of requirements) {
    const progress = taskProgress(requirement, byId);
    checklistDone += progress.done;
    checklistTotal += progress.total;
  }

  const openCount = requirements.filter((requirement) => !requirement.checked).length;
  const doneCount = requirements.length - openCount;
  const summaryParts = [
    t(`${openCount} 条未完成需求`, `${openCount} open`),
  ];
  if (doneCount > 0) summaryParts.push(t(`${doneCount} 条已完成`, `${doneCount} done`));
  if (checklistTotal > 0) {
    summaryParts.push(t(`${checklistDone}/${checklistTotal} checklist`, `${checklistDone}/${checklistTotal} checklist`));
  }
  head.createSpan({ cls: 'pl-project-summary', text: summaryParts.join(' · ') });

  if (project.homeNotePath) {
    createIconButton(
      head,
      'file-text',
      t('打开项目主页', 'Open project note'),
      () => ctx.actions.openProject(project),
      'pl-project-open',
    );
  }

  const cards = section.createDiv({ cls: 'pl-req-list' });
  for (const requirement of requirements) {
    renderRequirementCard(cards, requirement, byId, ctx);
  }
}

function renderRequirementCard(
  parent: HTMLElement,
  task: TaskNode,
  byId: Map<string, TaskNode>,
  ctx: ViewRenderContext,
): void {
  const children = directChildren(task, byId);
  const descendants = descendantTasks(task, byId);
  const progress = taskProgress(task, byId);
  const collapsed = children.length > 0 && ctx.collapsedIds.has(task.id);

  const card = parent.createEl('article', {
    cls: `pl-req-card ${accentClass(task.project)} ${task.checked ? 'is-done' : ''}`.trim(),
    attr: { 'data-task-id': task.id },
  });
  const main = card.createDiv({ cls: 'pl-req-main' });

  createCheckButton(
    main,
    task.checked,
    task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
    () => ctx.actions.toggleTask(task),
  );

  const content = main.createDiv({ cls: 'pl-req-content' });
  const titleText = task.displayText || t('（未命名需求）', '(Untitled requirement)');
  const title = content.createEl('button', {
    cls: 'pl-req-title',
    text: titleText,
    attr: { type: 'button', title: titleText },
  });
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openTask(task);
  });

  const meta = content.createDiv({ cls: 'pl-req-meta' });
  if (task.section) {
    meta.createSpan({ cls: 'pl-meta-section', text: task.section });
  }
  if (task.noteTitle && task.noteTitle !== task.project) {
    meta.createSpan({ cls: 'pl-meta-note', text: task.noteTitle });
  }
  if (children.length > 0) {
    meta.createSpan({
      cls: 'pl-meta-checklist',
      text: t(
        `${children.length} 项顶层 checklist`,
        `${children.length} checklist group${children.length === 1 ? '' : 's'}`,
      ),
    });
  }

  const actions = main.createDiv({ cls: 'pl-req-actions' });
  createDateChip(
    actions,
    task,
    ctx.today,
    ctx.chinese,
    () => ctx.actions.openDatePicker(task),
  );

  if (children.length > 0) {
    createIconButton(
      actions,
      collapsed ? 'chevron-right' : 'chevron-down',
      collapsed ? t('展开 checklist', 'Expand checklist') : t('收起 checklist', 'Collapse checklist'),
      () => ctx.toggleCollapsed(task.id),
      'pl-collapse-btn',
    );
  }

  createIconButton(
    actions,
    'ellipsis',
    t('更多操作', 'More actions'),
    (event) => ctx.actions.openMenu(event, task),
  );

  if (progress.total > 0) {
    const progressRow = card.createDiv({ cls: 'pl-req-progress-row' });
    addProgress(progressRow, progress.done, progress.total);
  }

  if (descendants.length > 0 && !collapsed) {
    const checklist = card.createDiv({ cls: 'pl-child-list' });
    for (const child of descendants) {
      renderChecklistRow(checklist, child, ctx);
    }
  }
}

function renderChecklistRow(
  parent: HTMLElement,
  task: TaskNode,
  ctx: ViewRenderContext,
): void {
  const depth = Math.min(Math.max(task.depth, 1), 6);
  const row = parent.createDiv({
    cls: `pl-child pl-indent-${depth} ${task.checked ? 'is-done' : ''}`.trim(),
    attr: { 'data-task-id': task.id },
  });

  createCheckButton(
    row,
    task.checked,
    task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
    () => ctx.actions.toggleTask(task),
    'pl-check-sm',
  );

  const titleText = task.displayText || t('（未命名 checklist）', '(Untitled checklist item)');
  const title = row.createEl('button', {
    cls: 'pl-child-title',
    text: titleText,
    attr: { type: 'button', title: titleText },
  });
  title.addEventListener('click', (event) => {
    event.stopPropagation();
    ctx.actions.openTask(task);
  });

  if (task.due) {
    row.createSpan({
      cls: 'pl-child-date',
      text: `📅 ${task.due.slice(5)}`,
    });
  }
}
