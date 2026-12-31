import {
  addDays,
  isValidIsoDate,
  monthStart,
  shiftMonth,
} from './dates.ts';
import { isRequirement } from './parser.ts';
import type { TaskNode } from './types.ts';

export type PeriodScope = 'quarter' | 'half' | 'year';
export type HalfScope = 'h1' | 'h2';
export type YearScope = 'full' | 'h1' | 'h2';

export interface PeriodRange {
  scope: PeriodScope;
  year: number;
  half?: 1 | 2;
  quarter?: 1 | 2 | 3 | 4;
  start: string;
  end: string;
  months: string[];
}

export interface TaskDateRange {
  start: string;
  end: string;
}

export interface PeriodSummary {
  range: PeriodRange;
  inPeriod: TaskNode[];
  open: TaskNode[];
  done: TaskNode[];
  overdue: TaskNode[];
  unscheduled: TaskNode[];
  completedUndated: TaskNode[];
  completionRate: number | null;
}

export function normalizeYearScope(value: unknown): YearScope {
  return value === 'h1' || value === 'h2' ? value : 'full';
}

export function quarterOf(iso: string): 1 | 2 | 3 | 4 {
  const month = Number(iso.slice(5, 7));
  if (month <= 3) return 1;
  if (month <= 6) return 2;
  if (month <= 9) return 3;
  return 4;
}

export function halfOf(iso: string): 1 | 2 {
  return Number(iso.slice(5, 7)) <= 6 ? 1 : 2;
}

export function quarterRange(anchorIso: string, delta = 0): PeriodRange {
  const safe = isValidIsoDate(anchorIso) ? anchorIso : `${new Date().getFullYear()}-01-01`;
  const month = Number(safe.slice(5, 7));
  const offsetInQuarter = (month - 1) % 3;
  const start = shiftMonth(monthStart(safe), -offsetInQuarter + Math.trunc(delta) * 3);
  const year = Number(start.slice(0, 4));
  const quarter = quarterOf(start);
  const months = [start, shiftMonth(start, 1), shiftMonth(start, 2)];
  return {
    scope: 'quarter',
    year,
    quarter,
    start,
    end: addDays(shiftMonth(start, 3), -1),
    months,
  };
}

export function halfRange(
  anchorIso: string,
  half?: 1 | 2,
  deltaYears = 0,
): PeriodRange {
  const safe = isValidIsoDate(anchorIso) ? anchorIso : `${new Date().getFullYear()}-01-01`;
  const targetHalf = half ?? halfOf(safe);
  const year = Number(safe.slice(0, 4)) + Math.trunc(deltaYears);
  const start = `${String(year).padStart(4, '0')}-${targetHalf === 1 ? '01' : '07'}-01`;
  const months: string[] = [];
  for (let index = 0; index < 6; index += 1) months.push(shiftMonth(start, index));
  return {
    scope: 'half',
    year,
    half: targetHalf,
    start,
    end: addDays(shiftMonth(start, 6), -1),
    months,
  };
}

export function yearRange(anchorIso: string, deltaYears = 0): PeriodRange {
  const safe = isValidIsoDate(anchorIso) ? anchorIso : `${new Date().getFullYear()}-01-01`;
  const year = Number(safe.slice(0, 4)) + Math.trunc(deltaYears);
  const start = `${String(year).padStart(4, '0')}-01-01`;
  const months: string[] = [];
  for (let index = 0; index < 12; index += 1) months.push(shiftMonth(start, index));
  return {
    scope: 'year',
    year,
    start,
    end: `${String(year).padStart(4, '0')}-12-31`,
    months,
  };
}

export function yearScopeRange(
  anchorIso: string,
  scope: YearScope,
  deltaYears = 0,
): PeriodRange {
  if (scope === 'h1') return halfRange(anchorIso, 1, deltaYears);
  if (scope === 'h2') return halfRange(anchorIso, 2, deltaYears);
  return yearRange(anchorIso, deltaYears);
}

export function shiftYearAnchor(anchorIso: string, deltaYears: number): string {
  const safe = isValidIsoDate(anchorIso) ? anchorIso : `${new Date().getFullYear()}-01-01`;
  const year = Number(safe.slice(0, 4)) + Math.trunc(deltaYears);
  return `${String(year).padStart(4, '0')}-${safe.slice(5)}`;
}

export function formatPeriodLabel(range: PeriodRange, chinese: boolean): string {
  if (range.scope === 'quarter') {
    return chinese
      ? `${range.year} 年 Q${range.quarter}`
      : `Q${range.quarter} ${range.year}`;
  }
  if (range.scope === 'half') {
    if (chinese) return `${range.year} 年${range.half === 1 ? '上半年' : '下半年'}`;
    return `${range.half === 1 ? 'H1' : 'H2'} ${range.year}`;
  }
  return chinese ? `${range.year} 年` : String(range.year);
}

export function formatMonthLabel(monthIso: string, chinese: boolean): string {
  const month = Number(monthIso.slice(5, 7));
  if (chinese) return `${month}月`;
  return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month - 1] ?? '';
}

export function taskDateRange(
  task: Pick<TaskNode, 'start' | 'due' | 'dailyDate'>,
): TaskDateRange | null {
  if (task.start && task.due && task.start <= task.due) {
    return { start: task.start, end: task.due };
  }
  if (task.due) return { start: task.due, end: task.due };
  if (task.start) return { start: task.start, end: task.start };
  if (task.dailyDate) return { start: task.dailyDate, end: task.dailyDate };
  return null;
}

export function overlapsPeriod(range: PeriodRange, task: TaskNode): boolean {
  const dates = taskDateRange(task);
  if (!dates) return false;
  return dates.start <= range.end && dates.end >= range.start;
}

export function completionDate(task: TaskNode): string | null {
  if (!task.checked) return null;
  if (task.completedDate) return task.completedDate;
  return taskDateRange(task)?.end ?? null;
}

export function isDateInPeriod(range: PeriodRange, iso: string | null): boolean {
  return iso !== null && iso >= range.start && iso <= range.end;
}

function overdueCutoff(range: PeriodRange, today: string): string {
  const afterPeriod = addDays(range.end, 1);
  return today < afterPeriod ? today : afterPeriod;
}

export function buildPeriodSummary(
  tasks: TaskNode[],
  range: PeriodRange,
  today: string,
): PeriodSummary {
  const requirements = tasks.filter(isRequirement);
  const done = requirements.filter(
    (task) => task.checked && isDateInPeriod(range, completionDate(task)),
  );
  const doneIds = new Set(done.map((task) => task.id));
  const open = requirements.filter((task) => !task.checked && overlapsPeriod(range, task));
  const inPeriod = requirements.filter((task) => {
    if (task.checked) return doneIds.has(task.id);
    return overlapsPeriod(range, task);
  });
  const cutoff = overdueCutoff(range, today);
  const overdue = requirements.filter(
    (task) => !task.checked && task.due !== null && task.due < cutoff,
  );
  const unscheduled = requirements.filter(
    (task) => !task.checked && taskDateRange(task) === null,
  );
  const completedUndated = requirements.filter(
    (task) => task.checked && completionDate(task) === null,
  );
  const total = done.length + open.length;
  return {
    range,
    inPeriod,
    open,
    done,
    overdue,
    unscheduled,
    completedUndated,
    completionRate: total > 0 ? done.length / total : null,
  };
}

export function periodMatrixTasks(
  tasks: TaskNode[],
  range: PeriodRange,
  today: string,
  showCompleted: boolean,
): TaskNode[] {
  const requirements = tasks.filter(isRequirement);
  const result = new Map<string, TaskNode>();
  for (const task of requirements) {
    if (!task.checked) {
      const overdue = task.due !== null && task.due < today;
      if (overlapsPeriod(range, task) || taskDateRange(task) === null || overdue) {
        result.set(task.id, task);
      }
      continue;
    }
    if (showCompleted && isDateInPeriod(range, completionDate(task))) {
      result.set(task.id, task);
    }
  }
  return [...result.values()];
}

export interface MonthSpan {
  startIndex: number;
  endIndex: number;
  clippedStart: boolean;
  clippedEnd: boolean;
}

export function monthSpanForTask(range: PeriodRange, task: TaskNode): MonthSpan | null {
  const dates = taskDateRange(task);
  if (!dates) return null;
  const startKey = dates.start.slice(0, 7);
  const endKey = dates.end.slice(0, 7);
  let startIndex = range.months.findIndex((month) => month.slice(0, 7) >= startKey);
  if (startIndex === -1) return null;
  let endIndex = -1;
  for (let index = 0; index < range.months.length; index += 1) {
    if ((range.months[index] ?? '').slice(0, 7) <= endKey) endIndex = index;
  }
  if (endIndex < startIndex) return null;
  const firstKey = range.months[0]?.slice(0, 7) ?? '';
  const lastKey = range.months[range.months.length - 1]?.slice(0, 7) ?? '';
  return {
    startIndex,
    endIndex,
    clippedStart: startKey < firstKey,
    clippedEnd: endKey > lastKey,
  };
}

export function monthOverlapCount(monthIso: string, tasks: TaskNode[]): number {
  const month = monthIso.slice(0, 7);
  return tasks.filter((task) => {
    const dates = taskDateRange(task);
    if (!dates) return false;
    return dates.start.slice(0, 7) <= month && dates.end.slice(0, 7) >= month;
  }).length;
}

export function compareTasksByDate(a: TaskNode, b: TaskNode): number {
  const aRange = taskDateRange(a);
  const bRange = taskDateRange(b);
  const aKey = aRange ? `${aRange.start}|${aRange.end}` : '9999-12-31';
  const bKey = bRange ? `${bRange.start}|${bRange.end}` : '9999-12-31';
  return aKey.localeCompare(bKey) || a.project.localeCompare(b.project, 'zh-CN') || a.line - b.line;
}
