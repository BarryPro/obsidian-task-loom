import { addDays, diffDays, startOfWeek } from '../dates.ts';
import type { TaskNode } from '../types.ts';

export const TIMELINE_WEEKS = 4;
export const TIMELINE_DAYS = TIMELINE_WEEKS * 7;

export type TimelineWeekSpan = 1 | 2 | 4;

export function timelineWeeksForWidth(width: number): TimelineWeekSpan {
  if (width <= 0) return TIMELINE_WEEKS;
  if (width < 580) return 1;
  if (width < 940) return 2;
  return TIMELINE_WEEKS;
}

export function timelineDays(
  today: string,
  offsetWeeks: number,
  weeks: number = TIMELINE_WEEKS,
): string[] {
  const windowStart = addDays(startOfWeek(today), offsetWeeks * 7);
  const days: string[] = [];
  const totalDays = Math.max(1, Math.trunc(weeks)) * 7;
  for (let index = 0; index < totalDays; index += 1) {
    days.push(addDays(windowStart, index));
  }
  return days;
}

export interface TaskDateRange {
  start: string;
  end: string;
}

export function taskDateRange(
  task: Pick<TaskNode, 'start' | 'due'>,
): TaskDateRange | null {
  if (task.start && task.due && task.start <= task.due) {
    return { start: task.start, end: task.due };
  }
  const single = task.due ?? task.start;
  return single ? { start: single, end: single } : null;
}

export function overlapsWindow(
  task: Pick<TaskNode, 'start' | 'due'>,
  windowStart: string,
  windowEnd: string,
): boolean {
  const range = taskDateRange(task);
  if (!range) return false;
  return range.start <= windowEnd && range.end >= windowStart;
}

export function shiftDateRange(
  task: Pick<TaskNode, 'start' | 'due'>,
  newStart: string,
): TaskDateRange | null {
  const range = taskDateRange(task);
  if (!range) return null;
  const duration = Math.max(0, diffDays(range.start, range.end));
  return { start: newStart, end: addDays(newStart, duration) };
}
