import { t } from '../i18n.ts';
import {
  directChildren,
  isRequirement,
  taskMap,
  taskProgress,
} from '../parser.ts';
import { projectDisplayName } from '../types.ts';
import type { ProjectInfo, TaskNode } from '../types.ts';
import {
  ALL_PROJECTS,
  addProgress,
  attachTaskContextMenu,
  createCheckButton,
  createDateChip,
  createIconButton,
  createProjectDot,
  matchesProject,
  renderEmpty,
} from './context.ts';
import type { ViewRenderContext } from './context.ts';
import {
  groupDailyRequirementsByDate,
  groupRequirementsBySection,
  projectCollapseKey,
} from './tree-model.ts';
import type { SectionGroup } from './tree-model.ts';

export function renderListView(host: HTMLElement, ctx: ViewRenderContext): void {
  const root = host.createDiv({ cls: 'pl-list-view' });
  const scoped = ctx.tasks.filter((task) => matchesProject(task, ctx.projectFilter));
  const byId = taskMap(scoped);
  const requirements = scoped.filter(
    (task) => isRequirement(task) && (ctx.showCompleted || !task.checked),
  );

  if (requirements.length === 0) {
    renderEmpty(
      root,
      'list-checks',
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
    renderProjectGroup(root, project, projectRequirements, byId, ctx);
    visited.add(project.name);
  }

  for (const [projectName, projectRequirements] of groups) {
    if (visited.has(projectName)) continue;
    const first = projectRequirements[0];
    renderProjectGroup(
      root,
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
  const collapseKey = projectCollapseKey(project.name);
  const collapsed = ctx.collapsedIds.has(collapseKey);
  const displayName = projectDisplayName(project.name, ctx.chinese);
  const section = host.createEl('section', {
    cls: `pl-project ${collapsed ? 'is-collapsed' : ''}`.trim(),
    attr: { 'data-project': project.name },
  });
  const head = section.createDiv({ cls: 'pl-project-head' });
  const toggle = createIconButton(
    head,
    collapsed ? 'chevron-right' : 'chevron-down',
    collapsed
      ? t(`展开项目：${project.name}`, `Expand project: ${project.name}`)
      : t(`收起项目：${project.name}`, `Collapse project: ${project.name}`),
    () => ctx.toggleCollapsed(collapseKey),
    'pl-tree-toggle pl-project-toggle',
  );
  toggle.setAttribute('aria-expanded', String(!collapsed));
  createProjectDot(head, project.name);
  if (project.homeNotePath) {
    const nameButton = head.createEl('button', {
      cls: 'pl-project-name pl-project-link',
      text: displayName,
      attr: {
        type: 'button',
        title: t('预览项目笔记', 'Preview project note'),
      },
    });
    nameButton.addEventListener('click', (event) => {
      event.stopPropagation();
      ctx.actions.openProject(project, event);
    });
  } else {
    head.createEl('h2', { cls: 'pl-project-name', text: displayName });
  }

  let checklistDone = 0;
  let checklistTotal = 0;
  for (const requirement of requirements) {
    const progress = taskProgress(requirement, byId);
    checklistDone += progress.done;
    checklistTotal += progress.total;
  }

  const openCount = requirements.filter((requirement) => !requirement.checked).length;
  const doneCount = requirements.length - openCount;
  const summaryParts = [t(`${openCount} 条未完成`, `${openCount} open`)];
  if (doneCount > 0) summaryParts.push(t(`${doneCount} 条已完成`, `${doneCount} done`));
  if (checklistTotal > 0) {
    summaryParts.push(
      t(`checklist ${checklistDone}/${checklistTotal}`, `checklist ${checklistDone}/${checklistTotal}`),
    );
  }
  head.createSpan({ cls: 'pl-project-summary', text: summaryParts.join(' · ') });

  if (project.homeNotePath) {
    createIconButton(
      head,
      'file-text',
      t('预览项目笔记', 'Preview project note'),
      (event) => ctx.actions.openProject(project, event),
      'pl-project-open',
    );
  }

  if (collapsed) return;

  const sectionGroups = project.kind === 'daily'
    ? groupDailyRequirementsByDate(requirements)
    : groupRequirementsBySection(requirements, project.name);
  for (const group of sectionGroups) {
    if (!group.label) {
      const list = section.createDiv({ cls: 'pl-req-list' });
      for (const requirement of group.tasks) {
        renderRequirementRow(list, requirement, byId, ctx);
      }
      continue;
    }
    renderSectionGroup(section, group, byId, ctx);
  }
}

function renderSectionGroup(
  host: HTMLElement,
  group: SectionGroup,
  byId: Map<string, TaskNode>,
  ctx: ViewRenderContext,
): void {
  const collapsed = ctx.collapsedIds.has(group.key);
  const wrap = host.createDiv({ cls: `pl-section ${collapsed ? 'is-collapsed' : ''}`.trim() });
  const head = wrap.createDiv({ cls: 'pl-section-head' });
  const toggle = createIconButton(
    head,
    collapsed ? 'chevron-right' : 'chevron-down',
    collapsed
      ? t(`展开分组：${group.fullLabel || group.label}`, `Expand group: ${group.fullLabel || group.label}`)
      : t(`收起分组：${group.fullLabel || group.label}`, `Collapse group: ${group.fullLabel || group.label}`),
    () => ctx.toggleCollapsed(group.key),
    'pl-tree-toggle pl-section-toggle',
  );
  toggle.setAttribute('aria-expanded', String(!collapsed));
  head.createSpan({
    cls: 'pl-section-label',
    text: group.label,
    attr: { title: group.fullLabel || group.label },
  });
  if (group.notePath) {
    createIconButton(
      head,
      'file-text',
      t('预览当天日报', 'Preview daily note'),
      (event) => {
        const first = group.tasks[0];
        if (first) ctx.actions.openTask(first, event);
      },
      'pl-section-open',
    );
  }
  const openCount = group.tasks.filter((task) => !task.checked).length;
  head.createSpan({
    cls: 'pl-section-count',
    text: t(`${openCount} 条`, `${openCount} open`),
  });

  if (collapsed) return;

  const list = wrap.createDiv({ cls: 'pl-req-list' });
  for (const requirement of group.tasks) {
    renderRequirementRow(list, requirement, byId, ctx);
  }
}

function renderRequirementRow(
  parent: HTMLElement,
  task: TaskNode,
  byId: Map<string, TaskNode>,
  ctx: ViewRenderContext,
): void {
  const children = directChildren(task, byId);
  const progress = taskProgress(task, byId);
  const collapsed = children.length > 0 && ctx.collapsedIds.has(task.id);

  const card = parent.createEl('article', {
    cls: `pl-req ${task.checked ? 'is-done' : ''} ${children.length > 0 ? 'has-children' : ''}`.trim(),
    attr: { 'data-task-id': task.id },
  });
  attachTaskContextMenu(card, task, ctx);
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
    ctx.actions.openTask(task, event);
  });

  const showNoteTitle = task.source !== 'daily'
    && task.noteTitle
    && task.noteTitle !== task.project;
  if (task.source === 'daily' || showNoteTitle || progress.total > 0) {
    const meta = content.createDiv({ cls: 'pl-req-meta' });
    if (task.source === 'daily') {
      const sourceLabel = task.dailyKind === 'thino'
        ? `Thino ${task.memoTime ?? ''}`.trim()
        : task.dailyKind === 'todo'
          ? '#Todo'
          : (task.sectionPath[task.sectionPath.length - 1] ?? t('日报', 'Daily'));
      meta.createSpan({
        cls: 'pl-meta-item pl-meta-source',
        text: sourceLabel,
        attr: task.memoText ? { title: task.memoText } : undefined,
      });
    } else if (showNoteTitle) {
      meta.createSpan({ cls: 'pl-meta-item', text: task.noteTitle });
    }
    if (progress.total > 0) {
      addProgress(meta, progress.done, progress.total);
    }
  }

  const actions = main.createDiv({ cls: 'pl-req-actions' });
  createDateChip(actions, task, ctx);

  if (children.length > 0) {
    const toggle = createIconButton(
      actions,
      collapsed ? 'chevron-right' : 'chevron-down',
      collapsed ? t('展开 checklist', 'Expand checklist') : t('收起 checklist', 'Collapse checklist'),
      () => ctx.toggleCollapsed(task.id),
      'pl-collapse-btn',
    );
    toggle.setAttribute('aria-expanded', String(!collapsed));
  }

  createIconButton(
    main,
    'ellipsis',
    t('更多操作', 'More actions'),
    (event) => ctx.actions.openMenu(event, task),
    'pl-req-more',
  );

  if (children.length > 0 && !collapsed) {
    const subtree = card.createDiv({ cls: 'pl-tree-children pl-req-children' });
    for (const child of children) {
      renderChecklistNode(subtree, child, byId, ctx);
    }
  }
}

function renderChecklistNode(
  parent: HTMLElement,
  task: TaskNode,
  byId: Map<string, TaskNode>,
  ctx: ViewRenderContext,
): void {
  const children = directChildren(task, byId);
  const collapsed = children.length > 0 && ctx.collapsedIds.has(task.id);
  const node = parent.createDiv({
    cls: `pl-tree-node ${task.checked ? 'is-done' : ''}`.trim(),
  });
  const row = node.createDiv({
    cls: `pl-child ${task.checked ? 'is-done' : ''}`.trim(),
    attr: { 'data-task-id': task.id },
  });
  attachTaskContextMenu(row, task, ctx);

  if (children.length > 0) {
    const toggle = createIconButton(
      row,
      collapsed ? 'chevron-right' : 'chevron-down',
      collapsed ? t('展开子任务', 'Expand subtasks') : t('收起子任务', 'Collapse subtasks'),
      () => ctx.toggleCollapsed(task.id),
      'pl-tree-toggle pl-child-toggle',
    );
    toggle.setAttribute('aria-expanded', String(!collapsed));
  } else {
    row.createSpan({ cls: 'pl-child-toggle-spacer' });
  }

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
    ctx.actions.openTask(task, event);
  });

  if (task.due) {
    row.createSpan({
      cls: 'pl-child-date',
      text: task.due.slice(5),
    });
  }
  createIconButton(
    row,
    'ellipsis',
    t('更多操作', 'More actions'),
    (event) => ctx.actions.openMenu(event, task),
    'pl-child-more',
  );

  if (children.length > 0 && !collapsed) {
    const subtree = node.createDiv({ cls: 'pl-tree-children' });
    for (const child of children) {
      renderChecklistNode(subtree, child, byId, ctx);
    }
  }
}
