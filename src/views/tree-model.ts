import type { TaskNode } from '../types.ts';

export interface SectionGroup {
  key: string;
  label: string;
  fullLabel: string;
  tasks: TaskNode[];
  notePath?: string;
}

export function projectCollapseKey(projectName: string): string {
  return `project:${projectName}`;
}

export function sectionPathOf(task: TaskNode): string[] {
  if (task.sectionPath.length > 0) return task.sectionPath;
  return task.section ? task.section.split(' / ') : [];
}

export function groupRequirementsBySection(
  requirements: TaskNode[],
  projectName: string,
): SectionGroup[] {
  const groups = new Map<string, SectionGroup>();
  for (const task of requirements) {
    const path = sectionPathOf(task);
    const noteLabel = task.noteTitle && task.noteTitle !== projectName ? task.noteTitle : '';
    const sectionTitle = path[path.length - 1] ?? '';
    const fullLabel = [noteLabel, path.join(' / ')].filter(Boolean).join(' / ');
    const key = `section:${projectName}\u0000${task.noteTitle}\u0000${task.section}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        label: sectionTitle || noteLabel,
        fullLabel,
        tasks: [],
      };
      groups.set(key, group);
    }
    group.tasks.push(task);
  }
  return [...groups.values()];
}

export function groupDailyRequirementsByDate(
  requirements: TaskNode[],
): SectionGroup[] {
  const groups = new Map<string, SectionGroup>();
  for (const task of requirements) {
    const date = task.dailyDate ?? task.noteTitle;
    const key = `daily:${date}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        label: date,
        fullLabel: date,
        tasks: [],
        notePath: task.filePath,
      };
      groups.set(key, group);
    }
    group.tasks.push(task);
  }
  const result = [...groups.values()];
  for (const group of result) {
    group.tasks.sort((a, b) => a.line - b.line);
  }
  return result.sort((a, b) => b.label.localeCompare(a.label));
}
