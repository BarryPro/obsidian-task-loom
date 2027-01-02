import { addDays, diffDays } from './dates.ts';
import type { TaskNode } from './types.ts';

export interface CalendarRangeSegment {
  task: TaskNode;
  week: number;
  colStart: number;
  colEnd: number;
  lane: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

export interface CalendarRangeLayout {
  segments: CalendarRangeSegment[];
  lanesByWeek: number[];
}

export type RangeResizeEdge = 'start' | 'end';

export interface RangeDates {
  start: string;
  end: string;
}

export function resizeRangeByEdge(
  edge: RangeResizeEdge,
  originalStart: string,
  originalEnd: string,
  pointerDate: string,
): RangeDates {
  if (edge === 'start') {
    return {
      start: pointerDate < originalEnd ? pointerDate : originalEnd,
      end: originalEnd,
    };
  }
  return {
    start: originalStart,
    end: pointerDate > originalStart ? pointerDate : originalStart,
  };
}

export function calendarCellIndexAtPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  weeks = 6,
): number {
  if (rect.width <= 0 || rect.height <= 0 || weeks <= 0) return -1;
  const xRatio = (clientX - rect.left) / rect.width;
  const yRatio = (clientY - rect.top) / rect.height;
  const column = Math.min(6, Math.max(0, Math.floor(xRatio * 7)));
  const week = Math.min(weeks - 1, Math.max(0, Math.floor(yRatio * weeks)));
  return week * 7 + column;
}

export function isMultiDayRangeTask(
  task: Pick<TaskNode, 'start' | 'due'>,
): boolean {
  return Boolean(task.start && task.due && task.start < task.due);
}

export function taskCoversDay(
  task: Pick<TaskNode, 'start' | 'due'>,
  iso: string,
): boolean {
  if (task.start && task.due && task.start <= task.due) {
    return iso >= task.start && iso <= task.due;
  }
  return (task.due ?? task.start) === iso;
}

export function taskOverlapsMonth(
  task: Pick<TaskNode, 'start' | 'due'>,
  monthKey: string,
): boolean {
  const start = task.start && task.due && task.start <= task.due
    ? task.start
    : (task.due ?? task.start);
  const end = task.start && task.due && task.start <= task.due
    ? task.due
    : (task.due ?? task.start);
  if (!start || !end) return false;
  return start.slice(0, 7) <= monthKey && end.slice(0, 7) >= monthKey;
}

export function buildCalendarRangeLayout(
  tasks: TaskNode[],
  gridStartIso: string,
  weeks = 6,
): CalendarRangeLayout {
  const segments: CalendarRangeSegment[] = [];
  const lanesByWeek = new Array<number>(weeks).fill(0);

  for (let week = 0; week < weeks; week += 1) {
    const weekStart = addDays(gridStartIso, week * 7);
    const weekEnd = addDays(weekStart, 6);
    const weekSegments: {
      task: TaskNode;
      colStart: number;
      colEnd: number;
      continuesBefore: boolean;
      continuesAfter: boolean;
    }[] = [];

    for (const task of tasks) {
      if (!isMultiDayRangeTask(task) || !task.start || !task.due) continue;
      if (task.due < weekStart || task.start > weekEnd) continue;
      const segStart = task.start > weekStart ? task.start : weekStart;
      const segEnd = task.due < weekEnd ? task.due : weekEnd;
      weekSegments.push({
        task,
        colStart: diffDays(weekStart, segStart),
        colEnd: diffDays(weekStart, segEnd),
        continuesBefore: task.start < segStart,
        continuesAfter: task.due > segEnd,
      });
    }

    weekSegments.sort((a, b) => {
      if (a.colStart !== b.colStart) return a.colStart - b.colStart;
      if (a.colEnd !== b.colEnd) return a.colEnd - b.colEnd;
      const projectOrder = a.task.project.localeCompare(b.task.project, 'zh-CN');
      return projectOrder !== 0 ? projectOrder : a.task.line - b.task.line;
    });

    const laneEnds: number[] = [];
    for (const segment of weekSegments) {
      let lane = laneEnds.findIndex((end) => end < segment.colStart);
      if (lane < 0) {
        lane = laneEnds.length;
        laneEnds.push(segment.colEnd);
      } else {
        laneEnds[lane] = segment.colEnd;
      }
      segments.push({ ...segment, week, lane });
    }
    lanesByWeek[week] = laneEnds.length;
  }

  return { segments, lanesByWeek };
}
