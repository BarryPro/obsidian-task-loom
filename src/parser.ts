import { isValidIsoDate } from './dates.ts';
import { stripQuadrantMarkers } from './quadrant.ts';
import { parseTaskTime } from './time.ts';
import type { ParsedNote, TaskNode } from './types.ts';

export const TASK_LINE_RE = /^(\s*)((?:[-*+]|\d+[.)]))\s+\[([^\]])\](?:\s+(.*))?$/;
export const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
export const FENCE_RE = /^(`{3,}|~{3,})/;
const DUE_RE = /📅\s*(\d{4}-\d{2}-\d{2})/u;
const START_RE = /(?:⏳|🛫)\s*(\d{4}-\d{2}-\d{2})/u;
const COMPLETED_RE = /✅\s*(\d{4}-\d{2}-\d{2})/u;
const ANY_DATE_RE = /(?:📅|⏳|🛫|✅)\s*\d{4}-\d{2}-\d{2}/gu;
const REQUIREMENT_TAG_RE = /(^|\s)#需求(?=\s|$)/gu;

export function countIndent(whitespace: string): number {
  return whitespace.replace(/\t/g, '    ').length;
}

export function isValidTaskLine(line: string): boolean {
  return TASK_LINE_RE.test(line);
}

export function extractDate(text: string, regex: RegExp): string | null {
  const match = regex.exec(text);
  if (!match?.[1]) return null;
  return isValidIsoDate(match[1]) ? match[1] : null;
}

export function extractDueDate(text: string): string | null {
  return extractDate(text, DUE_RE);
}

export function extractStartDate(text: string): string | null {
  return extractDate(text, START_RE);
}

export function extractCompletedDate(text: string): string | null {
  return extractDate(text, COMPLETED_RE);
}

export function simplifyMarkdown(text: string): string {
  return text
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target: string, alias?: string) => {
      if (alias) return alias;
      const cleanTarget = target.trim();
      const last = cleanTarget.split('/').pop() ?? cleanTarget;
      return last.replace(/\.md$/i, '');
    })
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function displayTextFromTaskText(text: string): string {
  const withoutMetadata = stripQuadrantMarkers(
    text
      .replace(ANY_DATE_RE, ' ')
      .replace(REQUIREMENT_TAG_RE, '$1'),
  );
  return simplifyMarkdown(withoutMetadata);
}

export function parseMarkdownTasks(
  content: string,
  filePath: string,
  project: string,
  projectPath: string,
): ParsedNote {
  const noteTitle = (filePath.split('/').pop() ?? filePath).replace(/\.md$/i, '');
  const lines = content.split(/\r?\n/);
  const tasks: TaskNode[] = [];
  const taskStack: TaskNode[] = [];
  const headingStack: { level: number; title: string }[] = [];
  let fence: { char: string; length: number } | null = null;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex] ?? '';
    const trimmed = line.trimStart();
    const fenceMatch = FENCE_RE.exec(trimmed);

    if (fenceMatch?.[1]) {
      const marker = fenceMatch[1];
      const char = marker.charAt(0);
      if (fence === null) {
        fence = { char, length: marker.length };
        continue;
      }
      if (char === fence.char && marker.length >= fence.length) {
        fence = null;
        continue;
      }
    }
    if (fence) continue;

    const headingMatch = HEADING_RE.exec(trimmed);
    if (headingMatch?.[1] && headingMatch[2]) {
      const level = headingMatch[1].length;
      const title = simplifyMarkdown(headingMatch[2].trim());
      taskStack.length = 0;
      while (headingStack.length > 0 && (headingStack[headingStack.length - 1]?.level ?? 0) >= level) {
        headingStack.pop();
      }
      if (level >= 2) headingStack.push({ level, title });
      continue;
    }

    const taskMatch = TASK_LINE_RE.exec(line);
    if (!taskMatch) continue;

    const whitespace = taskMatch[1] ?? '';
    const status = taskMatch[3] ?? ' ';
    const rawText = (taskMatch[4] ?? '').trim();
    const indent = countIndent(whitespace);

    while (taskStack.length > 0 && (taskStack[taskStack.length - 1]?.indent ?? -1) >= indent) {
      taskStack.pop();
    }
    const parent = taskStack[taskStack.length - 1] ?? null;
    const id = `${filePath}:${lineIndex}`;
    const sectionPath = headingStack.map((heading) => heading.title);
    const time = parseTaskTime(rawText);
    const task: TaskNode = {
      id,
      filePath,
      line: lineIndex,
      rawLine: line,
      indent,
      status,
      checked: status.toLowerCase() === 'x',
      text: rawText,
      displayText: displayTextFromTaskText(rawText),
      due: extractDate(rawText, DUE_RE),
      start: extractDate(rawText, START_RE),
      completedDate: extractDate(rawText, COMPLETED_RE),
      timeStart: time.start,
      timeEnd: time.end,
      project,
      projectPath,
      noteTitle,
      section: sectionPath.join(' / '),
      sectionPath,
      parentId: parent?.id ?? null,
      children: [],
      depth: parent ? parent.depth + 1 : 0,
      source: 'project',
    };

    if (parent) parent.children.push(id);
    tasks.push(task);
    taskStack.push(task);
  }

  return { path: filePath, project, noteTitle, tasks };
}

export function taskMap(tasks: TaskNode[]): Map<string, TaskNode> {
  return new Map(tasks.map((task) => [task.id, task]));
}

export function directChildren(task: TaskNode, byId: Map<string, TaskNode>): TaskNode[] {
  return task.children
    .map((id) => byId.get(id))
    .filter((child): child is TaskNode => child !== undefined);
}

export function descendantTasks(task: TaskNode, byId: Map<string, TaskNode>): TaskNode[] {
  const result: TaskNode[] = [];
  const stack = directChildren(task, byId).reverse();
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    result.push(current);
    const children = directChildren(current, byId);
    for (let i = children.length - 1; i >= 0; i -= 1) {
      const child = children[i];
      if (child) stack.push(child);
    }
  }
  return result;
}

export function taskProgress(
  task: TaskNode,
  byId: Map<string, TaskNode>,
): { done: number; total: number } {
  const descendants = descendantTasks(task, byId);
  return {
    done: descendants.filter((item) => item.checked).length,
    total: descendants.length,
  };
}

export function isRequirement(task: TaskNode): boolean {
  return task.parentId === null;
}
