import { addDays } from './dates.ts';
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
  return calendarCellIndexAtGridPoint(clientX, clientY, rect, 7, weeks);
}

export function calendarCellIndexAtGridPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  columns: number,
  rows: number,
): number {
  if (rect.width <= 0 || rect.height <= 0 || columns <= 0 || rows <= 0) return -1;
  const xRatio = (clientX - rect.left) / rect.width;
  const yRatio = (clientY - rect.top) / rect.height;
  const column = Math.min(columns - 1, Math.max(0, Math.floor(xRatio * columns)));
  const row = Math.min(rows - 1, Math.max(0, Math.floor(yRatio * rows)));
  return row * columns + column;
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
  const rows: string[][] = [];
  for (let week = 0; week < weeks; week += 1) {
    const row: string[] = [];
    for (let day = 0; day < 7; day += 1) {
      row.push(addDays(gridStartIso, week * 7 + day));
    }
    rows.push(row);
  }
  return buildCalendarRangeLayoutForRows(tasks, rows);
}

/**
 * Lays out multi-day range bars on arbitrary rows of dates. Each row must be a
 * chronologically ordered list of dates (typically a week, or a Mon–Fri
 * workweek). Rows do not need to be contiguous with each other.
 */
export function buildCalendarRangeLayoutForRows(
  tasks: TaskNode[],
  rows: string[][],
): CalendarRangeLayout {
  const segments: CalendarRangeSegment[] = [];
  const lanesByWeek = new Array<number>(rows.length).fill(0);

  for (let week = 0; week < rows.length; week += 1) {
    const row = rows[week] ?? [];
    if (row.length === 0) continue;
    const weekSegments: {
      task: TaskNode;
      colStart: number;
      colEnd: number;
      continuesBefore: boolean;
      continuesAfter: boolean;
    }[] = [];

    for (const task of tasks) {
      if (!isMultiDayRangeTask(task) || !task.start || !task.due) continue;
      let colStart = -1;
      let colEnd = -1;
      for (let column = 0; column < row.length; column += 1) {
        const iso = row[column];
        if (!iso) continue;
        if (iso >= task.start && iso <= task.due) {
          if (colStart < 0) colStart = column;
          colEnd = column;
        }
      }
      if (colStart < 0 || colEnd < colStart) continue;
      const segStart = row[colStart] ?? task.start;
      const segEnd = row[colEnd] ?? task.due;
      weekSegments.push({
        task,
        colStart,
        colEnd,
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
