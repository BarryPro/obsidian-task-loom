import type { TaskNode } from './types.ts';
import {
  DAY_PLAN_MAX_END_MINUTES,
  DAY_PLAN_MINUTES_PER_DAY,
  DAY_PLAN_MIN_MINUTES,
  DAY_PLAN_SNAP_MINUTES,
  clampMinutes,
  defaultStartForDate,
  endTimeFor,
  minutesToTime,
  snapMinutes,
  timeToMinutes,
} from './time.ts';

export interface DayPlanBlock {
  task: TaskNode;
  startMin: number;
  endMin: number;
  lane: number;
  lanes: number;
}

export interface DayPlanLayout {
  blocks: DayPlanBlock[];
  untimed: TaskNode[];
  windowStartMin: number;
  windowEndMin: number;
}

export interface ResolvedTaskTime {
  startMin: number;
  endMin: number;
}

export function isSingleDayProjectTask(task: TaskNode, date: string): boolean {
  if (task.source !== 'project') return false;
  if (task.start && task.due && task.start < task.due) return false;
  return (task.due ?? task.start) === date;
}

export function collectDayTasks(tasks: TaskNode[], date: string): TaskNode[] {
  const result: TaskNode[] = [];
  for (const task of tasks) {
    const belongs = task.source === 'daily'
      ? task.dailyDate === date
      : isSingleDayProjectTask(task, date);
    if (!belongs) continue;
    if (task.parentId !== null && !task.timeStart) continue;
    result.push(task);
  }
  return result;
}

export function resolveTaskTime(
  task: TaskNode,
  defaultMinutes: number,
): ResolvedTaskTime | null {
  if (!task.timeStart) return null;
  const startMin = timeToMinutes(task.timeStart);
  if (startMin === null || startMin >= DAY_PLAN_MINUTES_PER_DAY) return null;
  let endMin = task.timeEnd ? timeToMinutes(task.timeEnd) : null;
  if (endMin === null || endMin <= startMin) {
    const duration = Math.max(DAY_PLAN_MIN_MINUTES, Math.round(defaultMinutes));
    endMin = Math.min(DAY_PLAN_MINUTES_PER_DAY, startMin + duration);
  }
  return { startMin, endMin };
}

function assignLanes(
  items: { task: TaskNode; startMin: number; endMin: number }[],
): DayPlanBlock[] {
  const sorted = items.slice().sort((a, b) => (
    a.startMin - b.startMin
    || b.endMin - a.endMin
    || a.task.id.localeCompare(b.task.id)
  ));
  const result: DayPlanBlock[] = [];
  let cluster: DayPlanBlock[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;

  const flush = (): void => {
    const lanes = Math.max(1, laneEnds.length);
    for (const block of cluster) block.lanes = lanes;
    result.push(...cluster);
    cluster = [];
    laneEnds = [];
    clusterEnd = -1;
  };

  for (const item of sorted) {
    if (item.startMin >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= item.startMin);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(item.endMin);
    } else {
      laneEnds[lane] = item.endMin;
    }
    clusterEnd = Math.max(clusterEnd, item.endMin);
    cluster.push({ task: item.task, startMin: item.startMin, endMin: item.endMin, lane, lanes: 1 });
  }
  flush();
  return result;
}

export function sortUntimedDayTasks(tasks: TaskNode[]): TaskNode[] {
  return tasks.slice().sort((a, b) => {
    if (a.checked !== b.checked) return a.checked ? 1 : -1;
    const aDaily = a.source === 'daily' ? 0 : 1;
    const bDaily = b.source === 'daily' ? 0 : 1;
    if (aDaily !== bDaily) return aDaily - bDaily;
    if (a.project !== b.project) return a.project.localeCompare(b.project, 'zh-CN');
    if (a.filePath !== b.filePath) return a.filePath.localeCompare(b.filePath);
    return a.line - b.line;
  });
}

export function buildDayPlan(
  tasks: TaskNode[],
  date: string,
  activeStartMin: number,
  activeEndMin: number,
  defaultMinutes: number,
): DayPlanLayout {
  const dayTasks = collectDayTasks(tasks, date);
  const timed: { task: TaskNode; startMin: number; endMin: number }[] = [];
  const untimed: TaskNode[] = [];

  for (const task of dayTasks) {
    const time = resolveTaskTime(task, defaultMinutes);
    if (time) timed.push({ task, startMin: time.startMin, endMin: time.endMin });
    else untimed.push(task);
  }

  let windowStartMin = Math.max(
    0,
    Math.min(DAY_PLAN_MINUTES_PER_DAY - 60, Math.round(activeStartMin)),
  );
  let windowEndMin = Math.max(
    1,
    Math.min(DAY_PLAN_MINUTES_PER_DAY, Math.round(activeEndMin)),
  );
  if (windowEndMin <= windowStartMin) {
    windowEndMin = Math.min(DAY_PLAN_MINUTES_PER_DAY, windowStartMin + 60);
  }
  for (const block of timed) {
    if (block.startMin < windowStartMin) {
      windowStartMin = Math.max(0, Math.floor(block.startMin / 60) * 60);
    }
    if (block.endMin > windowEndMin) {
      windowEndMin = Math.min(
        DAY_PLAN_MINUTES_PER_DAY,
        Math.ceil(block.endMin / 60) * 60,
      );
    }
  }
  if (windowEndMin <= windowStartMin) windowEndMin = Math.min(DAY_PLAN_MINUTES_PER_DAY, windowStartMin + 60);

  return {
    blocks: assignLanes(timed),
    untimed: sortUntimedDayTasks(untimed),
    windowStartMin,
    windowEndMin,
  };
}

export function countDayPlanStats(
  layout: DayPlanLayout,
): { timed: number; untimed: number; done: number } {
  const all = [
    ...layout.blocks.map((block) => block.task),
    ...layout.untimed,
  ];
  return {
    timed: layout.blocks.length,
    untimed: layout.untimed.length,
    done: all.filter((task) => task.checked).length,
  };
}

export function defaultTimeRange(
  date: string,
  today: string,
  defaultMinutes: number,
  now: Date = new Date(),
): { start: string; end: string } {
  const start = defaultStartForDate(date, today, now);
  return { start, end: endTimeFor(start, defaultMinutes) };
}

export interface DaySelectionRange {
  startMin: number;
  endMin: number;
}

/**
 * Turn a pointer position on the day timeline into a task time range.
 * A plain click uses the default duration; dragging selects the span between
 * the anchor and the pointer (in either direction), snapped to 15 minutes.
 */
export function selectionRangeFromDrag(
  anchorMinutes: number,
  pointerMinutes: number,
  dragged: boolean,
  defaultMinutes: number,
): DaySelectionRange {
  const step = DAY_PLAN_SNAP_MINUTES;
  const minDuration = DAY_PLAN_MIN_MINUTES;
  const defaultDuration = Math.max(minDuration, Math.round(defaultMinutes));
  const anchor = clampMinutes(
    snapMinutes(anchorMinutes, step),
    0,
    DAY_PLAN_MINUTES_PER_DAY - minDuration,
  );
  const pointer = clampMinutes(
    snapMinutes(pointerMinutes, step),
    0,
    DAY_PLAN_MINUTES_PER_DAY,
  );
  if (!dragged || pointer === anchor) {
    const start = Math.min(anchor, DAY_PLAN_MINUTES_PER_DAY - defaultDuration);
    return {
      startMin: start,
      endMin: Math.min(DAY_PLAN_MINUTES_PER_DAY, start + defaultDuration),
    };
  }
  if (pointer > anchor) {
    return {
      startMin: anchor,
      endMin: Math.max(pointer, anchor + minDuration),
    };
  }
  return {
    startMin: Math.max(0, Math.min(pointer, anchor - minDuration)),
    endMin: anchor,
  };
}

export function moveTimeTarget(
  startMin: number,
  endMin: number,
  deltaMinutes: number,
  snapStep: number = DAY_PLAN_SNAP_MINUTES,
): { start: string; end: string } {
  const duration = Math.max(DAY_PLAN_MIN_MINUTES, endMin - startMin);
  const rawStart = snapMinutes(startMin + deltaMinutes, snapStep);
  const newStart = clampMinutes(
    rawStart,
    0,
    Math.max(0, DAY_PLAN_MINUTES_PER_DAY - duration),
  );
  return { start: minutesToTime(newStart), end: minutesToTime(newStart + duration) };
}

export function resizeTimeTarget(
  startMin: number,
  endMin: number,
  deltaMinutes: number,
  snapStep: number = DAY_PLAN_SNAP_MINUTES,
): { start: string; end: string } {
  const minEnd = Math.min(DAY_PLAN_MINUTES_PER_DAY, startMin + DAY_PLAN_MIN_MINUTES);
  const rawEnd = snapMinutes(endMin + deltaMinutes, snapStep);
  const newEnd = clampMinutes(rawEnd, minEnd, DAY_PLAN_MAX_END_MINUTES);
  return { start: minutesToTime(startMin), end: minutesToTime(newEnd) };
}

export function placeTimeTarget(
  dropMinutes: number,
  durationMinutes: number,
  snapStep: number = DAY_PLAN_SNAP_MINUTES,
): { start: string; end: string } {
  const duration = Math.max(DAY_PLAN_MIN_MINUTES, Math.round(durationMinutes));
  const rawStart = snapMinutes(dropMinutes, snapStep);
  const startMin = clampMinutes(
    rawStart,
    0,
    Math.max(0, DAY_PLAN_MAX_END_MINUTES - DAY_PLAN_MIN_MINUTES),
  );
  const endMin = Math.min(DAY_PLAN_MAX_END_MINUTES, startMin + duration);
  return { start: minutesToTime(startMin), end: minutesToTime(endMin) };
}
