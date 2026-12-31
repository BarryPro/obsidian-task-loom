import { addDays, isValidIsoDate } from './dates.ts';
import {
  FENCE_RE,
  HEADING_RE,
  TASK_LINE_RE,
  countIndent,
  displayTextFromTaskText,
  extractCompletedDate,
  extractDueDate,
  extractStartDate,
  simplifyMarkdown,
} from './parser.ts';
import { DAILY_GROUP } from './types.ts';
import { parseTaskTime } from './time.ts';
import type {
  DailyNotesRange,
  DailyTaskKind,
  ParsedNote,
  TaskNode,
} from './types.ts';

const DAILY_NOTE_RE = /^(\d{4}-\d{2}-\d{2})\.md$/;
const THINO_MEMO_RE = /^[-*+]\s+(\d{1,2}:\d{2})(?::\d{2})?(?:\s+(.*))?$/;
const LOGSEQ_TODO_RE = /Logseq\s*&\s*#Todo/i;

export const DAILY_RANGES: DailyNotesRange[] = [
  'recent-7',
  'recent-14',
  'recent-30',
  'recent-90',
  'all',
];

const EXCLUDED_BLOCK_TAGS = [
  'gh-digest',
  'hf-digest',
  'chip-digest',
  'english-digest',
  'ai-news',
  'agent-digest',
  'agent-daily-todo',
];

export interface DailyParseOptions {
  includeThino?: boolean;
  includeLogseq?: boolean;
}

export function normalizeDailyNotesRange(value: unknown): DailyNotesRange {
  return typeof value === 'string' && (DAILY_RANGES as string[]).includes(value)
    ? value as DailyNotesRange
    : 'recent-30';
}

export function isDailyNotePath(filePath: string): boolean {
  const name = filePath.split('/').pop() ?? '';
  return DAILY_NOTE_RE.test(name);
}

export function dailyDateFromPath(filePath: string): string | null {
  const name = filePath.split('/').pop() ?? '';
  const match = DAILY_NOTE_RE.exec(name);
  if (!match?.[1] || !isValidIsoDate(match[1])) return null;
  return match[1];
}

export function dailyRangeCutoff(today: string, range: DailyNotesRange): string | null {
  switch (range) {
    case 'recent-7':
      return addDays(today, -6);
    case 'recent-14':
      return addDays(today, -13);
    case 'recent-30':
      return addDays(today, -29);
    case 'recent-90':
      return addDays(today, -89);
    case 'all':
      return null;
  }
}

export function isDailyDateInRange(
  date: string,
  today: string,
  range: DailyNotesRange,
): boolean {
  const cutoff = dailyRangeCutoff(today, range);
  return cutoff === null || date >= cutoff;
}

interface BlockMarker {
  tag: string;
  closing: boolean;
}

function excludedMarker(line: string): BlockMarker | null {
  const comment = /<!--([\s\S]*?)-->/.exec(line)?.[1] ?? '';
  const match = /^\s*(\/)?\s*([a-z0-9-]+)/i.exec(comment);
  if (!match?.[2]) return null;
  const tag = match[2].toLowerCase();
  if (!EXCLUDED_BLOCK_TAGS.includes(tag)) return null;
  return {
    tag,
    closing: Boolean(match[1]) || /:end\b/i.test(comment),
  };
}

function normalizeTime(value: string): string {
  const [hourText, minuteText] = value.split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return value;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function parseDailyNote(
  content: string,
  filePath: string,
  dailyDate: string,
  dailyFolder: string,
  options: DailyParseOptions = {},
): ParsedNote {
  const includeThino = options.includeThino !== false;
  const includeLogseq = options.includeLogseq !== false;
  const lines = content.split(/\r?\n/);
  const tasks: TaskNode[] = [];
  const taskStack: TaskNode[] = [];
  const headingStack: { level: number; title: string }[] = [];
  let fence: { char: string; length: number } | null = null;
  let excludedDepth = 0;
  let inLogseqTodo = false;
  let inThinoMemo = false;
  let currentMemo: { time: string; text: string } | null = null;

  const addTask = (
    taskMatch: RegExpExecArray,
    lineIndex: number,
    line: string,
    kind: DailyTaskKind,
    memo: { time: string; text: string } | null,
  ): void => {
    if (kind === 'thino' && !includeThino) return;
    if (kind === 'todo' && !includeLogseq) return;
    const whitespace = taskMatch[1] ?? '';
    const status = taskMatch[3] ?? ' ';
    const rawText = (taskMatch[4] ?? '').trim();
    const indent = countIndent(whitespace);
    while (taskStack.length > 0 && (taskStack[taskStack.length - 1]?.indent ?? -1) >= indent) {
      taskStack.pop();
    }
    const parent = taskStack[taskStack.length - 1] ?? null;
    const sectionPath = headingStack.map((heading) => heading.title);
    const time = parseTaskTime(rawText);
    const task: TaskNode = {
      id: `${filePath}:${lineIndex}`,
      filePath,
      line: lineIndex,
      rawLine: line,
      indent,
      status,
      checked: status.toLowerCase() === 'x',
      text: rawText,
      displayText: displayTextFromTaskText(rawText),
      due: extractDueDate(rawText),
      start: extractStartDate(rawText),
      completedDate: extractCompletedDate(rawText),
      timeStart: time.start,
      timeEnd: time.end,
      project: DAILY_GROUP,
      projectPath: dailyFolder,
      noteTitle: dailyDate,
      section: sectionPath.join(' / '),
      sectionPath,
      parentId: parent?.id ?? null,
      children: [],
      depth: parent ? parent.depth + 1 : 0,
      source: 'daily',
      dailyKind: kind,
      dailyDate,
      memoTime: memo?.time,
      memoText: memo?.text,
    };
    if (parent) parent.children.push(task.id);
    tasks.push(task);
    taskStack.push(task);
  };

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

    const marker = excludedMarker(line);
    if (marker) {
      if (marker.closing) {
        excludedDepth = Math.max(0, excludedDepth - 1);
      } else {
        excludedDepth += 1;
      }
      continue;
    }
    if (excludedDepth > 0) continue;

    const headingMatch = HEADING_RE.exec(trimmed);
    if (headingMatch?.[1] && headingMatch[2]) {
      inThinoMemo = false;
      currentMemo = null;
      taskStack.length = 0;
      const level = headingMatch[1].length;
      const title = simplifyMarkdown(headingMatch[2].trim());
      while (headingStack.length > 0 && (headingStack[headingStack.length - 1]?.level ?? 0) >= level) {
        headingStack.pop();
      }
      if (level >= 2) headingStack.push({ level, title });
      inLogseqTodo = LOGSEQ_TODO_RE.test(title);
      continue;
    }

    if (inThinoMemo) {
      if (line.trim() === '') {
        inThinoMemo = false;
        currentMemo = null;
        continue;
      }
      if (/^\s/.test(line)) {
        const taskMatch = TASK_LINE_RE.exec(line);
        if (taskMatch) addTask(taskMatch, lineIndex, line, 'thino', currentMemo);
        continue;
      }
      inThinoMemo = false;
      currentMemo = null;
    }

    const memoMatch = THINO_MEMO_RE.exec(line);
    if (memoMatch?.[1]) {
      inThinoMemo = true;
      currentMemo = {
        time: normalizeTime(memoMatch[1]),
        text: (memoMatch[2] ?? '').trim(),
      };
      taskStack.length = 0;
      continue;
    }

    const taskMatch = TASK_LINE_RE.exec(line);
    if (taskMatch) {
      addTask(taskMatch, lineIndex, line, inLogseqTodo ? 'todo' : 'note', null);
      continue;
    }

    if (line.trim() !== '' && !/^\s/.test(line)) {
      taskStack.length = 0;
    }
  }

  return {
    path: filePath,
    project: DAILY_GROUP,
    noteTitle: dailyDate,
    tasks,
  };
}
