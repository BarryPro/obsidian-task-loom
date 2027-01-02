import { addDays, isValidIsoDate } from './dates.ts';
import type { TaskNode } from './types.ts';

export type QuadrantId = 'q1' | 'q2' | 'q3' | 'q4';

export const QUADRANTS: QuadrantId[] = ['q1', 'q2', 'q3', 'q4'];
export const QUADRANT_URGENT_DAY_OPTIONS = [3, 7, 14];
export const QUADRANT_MAX_ITEM_OPTIONS = [5, 8, 10, 15];
export const DEFAULT_QUADRANT_MAX_ITEMS = 8;

const IMPORTANT_MARKERS = /[⏫🔺🔼]/u;
const NOT_IMPORTANT_MARKERS = /[🔽⏬]/u;
const URGENT_MARKERS = /🔥/u;
const NOT_URGENT_MARKERS = /🧊/u;
const ALL_MARKERS = /[🔥🧊⏫🔺🔼🔽⏬]/gu;
const MARKER_WITH_SPACE = /[ \t]*[🔥🧊⏫🔺🔼🔽⏬][ \t]*/gu;
const DATE_MARKER = /(?:📅|⏳|🛫|✅)\s*\d{4}-\d{2}-\d{2}/u;
const BLOCK_ID_RE = /(\s+\^[A-Za-z0-9-]+)\s*$/;
const INDENT_RE = /^[ \t]*/;

export interface QuadrantFlags {
  important: boolean | null;
  urgent: boolean | null;
}

export function isQuadrantId(value: unknown): value is QuadrantId {
  return typeof value === 'string' && (QUADRANTS as string[]).includes(value);
}

export function normalizeQuadrantUrgentDays(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return 7;
  const rounded = Math.round(parsed);
  return QUADRANT_URGENT_DAY_OPTIONS.includes(rounded) ? rounded : 7;
}

export function normalizeQuadrantMaxItems(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_QUADRANT_MAX_ITEMS;
  const rounded = Math.round(parsed);
  if (rounded === 0) return 0;
  return QUADRANT_MAX_ITEM_OPTIONS.includes(rounded) ? rounded : DEFAULT_QUADRANT_MAX_ITEMS;
}

export function limitQuadrantTasks<T>(
  tasks: T[],
  maxItems: number,
  expanded: boolean,
): { visible: T[]; hiddenCount: number } {
  if (maxItems <= 0 || tasks.length <= maxItems) {
    return { visible: tasks, hiddenCount: 0 };
  }
  return {
    visible: expanded ? tasks : tasks.slice(0, maxItems),
    hiddenCount: tasks.length - maxItems,
  };
}

export function quadrantFlags(quadrant: QuadrantId): { important: boolean; urgent: boolean } {
  return {
    important: quadrant === 'q1' || quadrant === 'q2',
    urgent: quadrant === 'q1' || quadrant === 'q3',
  };
}

export function quadrantFromFlags(important: boolean, urgent: boolean): QuadrantId {
  if (important) return urgent ? 'q1' : 'q2';
  return urgent ? 'q3' : 'q4';
}

export function quadrantTitle(quadrant: QuadrantId, chinese: boolean): string {
  switch (quadrant) {
    case 'q1':
      return chinese ? '重要且紧急' : 'Important & urgent';
    case 'q2':
      return chinese ? '重要不紧急' : 'Important, not urgent';
    case 'q3':
      return chinese ? '紧急不重要' : 'Urgent, not important';
    case 'q4':
      return chinese ? '不重要不紧急' : 'Not important, not urgent';
  }
}

export function quadrantHint(quadrant: QuadrantId, chinese: boolean): string {
  switch (quadrant) {
    case 'q1':
      return chinese ? '立即处理' : 'Do now';
    case 'q2':
      return chinese ? '安排时间' : 'Schedule it';
    case 'q3':
      return chinese ? '尽快解决或委托' : 'Handle or delegate';
    case 'q4':
      return chinese ? '稍后再说' : 'Later';
  }
}

export function parseQuadrantMarkers(text: string): QuadrantFlags {
  let important: boolean | null = null;
  let urgent: boolean | null = null;
  if (NOT_IMPORTANT_MARKERS.test(text)) important = false;
  else if (IMPORTANT_MARKERS.test(text)) important = true;
  if (URGENT_MARKERS.test(text)) urgent = true;
  else if (NOT_URGENT_MARKERS.test(text)) urgent = false;
  return { important, urgent };
}

export function stripQuadrantMarkers(text: string): string {
  return text.replace(ALL_MARKERS, ' ');
}

export function dateUrgency(
  task: Pick<TaskNode, 'due' | 'start' | 'dailyDate'>,
  today: string,
  windowDays = 7,
): boolean {
  const anchor = task.due ?? task.start ?? task.dailyDate ?? null;
  if (!anchor || !isValidIsoDate(anchor) || !isValidIsoDate(today)) return false;
  const days = Math.max(1, Math.trunc(windowDays));
  return anchor <= addDays(today, days - 1);
}

export function taskQuadrant(task: TaskNode, today: string, windowDays = 7): QuadrantId {
  const flags = parseQuadrantMarkers(task.text);
  const important = flags.important ?? true;
  const urgent = flags.urgent ?? dateUrgency(task, today, windowDays);
  return quadrantFromFlags(important, urgent);
}

interface SplitLine {
  indent: string;
  body: string;
  blockId: string;
}

function splitLine(line: string): SplitLine {
  const indent = INDENT_RE.exec(line)?.[0] ?? '';
  const rest = line.slice(indent.length);
  const blockMatch = BLOCK_ID_RE.exec(rest);
  const blockId = blockMatch?.[1] ?? '';
  const body = blockMatch ? rest.slice(0, rest.length - blockMatch[0].length) : rest;
  return { indent, body, blockId };
}

function normalizeBodySpacing(body: string): string {
  return body.replace(/[ \t]{2,}/g, ' ').trimEnd();
}

function insertBeforeDates(body: string, markers: string[]): string {
  if (markers.length === 0) return body;
  const dateMatch = DATE_MARKER.exec(body);
  const token = markers.join(' ');
  if (!dateMatch) return `${body.trimEnd()} ${token}`.trimEnd();
  const before = body.slice(0, dateMatch.index).trimEnd();
  const after = body.slice(dateMatch.index);
  return `${before} ${token} ${after}`;
}

export function applyQuadrantToLine(
  line: string,
  quadrant: QuadrantId,
  defaultUrgent: boolean,
): string {
  const { indent, body, blockId } = splitLine(line);
  const existing = parseQuadrantMarkers(body);
  const positivePriority = IMPORTANT_MARKERS.exec(body)?.[0] ?? null;
  const cleaned = normalizeBodySpacing(body.replace(MARKER_WITH_SPACE, ' '));
  const desired = quadrantFlags(quadrant);
  const markers: string[] = [];

  if (!desired.important) {
    markers.push('🔽');
  } else if (existing.important === true && positivePriority) {
    markers.push(positivePriority);
  }

  if (desired.urgent) {
    if (!defaultUrgent) markers.push('🔥');
  } else if (defaultUrgent) {
    markers.push('🧊');
  }

  return `${indent}${insertBeforeDates(cleaned, markers)}${blockId}`;
}

export function removeQuadrantFromLine(line: string): string {
  const { indent, body, blockId } = splitLine(line);
  const cleaned = normalizeBodySpacing(body.replace(MARKER_WITH_SPACE, ' '));
  return `${indent}${cleaned}${blockId}`;
}
