import {
  addDays,
  buildMonthGrid,
  diffDays,
  formatLongDate,
  formatMonthLabel,
  formatRangeLabel,
  isValidIsoDate,
  monthStart,
  parseIsoDate,
  startOfWeek,
  toIsoDate,
  weekdayIndex,
} from './dates.ts';
import type { CalendarCell } from './dates.ts';
import type { CalendarMode, TaskNode } from './types.ts';

export const CALENDAR_MODES: { value: CalendarMode; zh: string; en: string }[] = [
  { value: 'month', zh: '月', en: 'Month' },
  { value: 'half', zh: '半月', en: 'Half month' },
  { value: 'week7', zh: '周 · 7天', en: 'Week · 7d' },
  { value: 'week5', zh: '周 · 5天', en: 'Week · 5d' },
  { value: 'three', zh: '3天', en: '3 days' },
  { value: 'day', zh: '1天', en: '1 day' },
];

export function normalizeCalendarMode(value: unknown): CalendarMode {
  return typeof value === 'string' && CALENDAR_MODES.some((item) => item.value === value)
    ? value as CalendarMode
    : 'month';
}

export function isDayColumnMode(mode: CalendarMode): boolean {
  return mode === 'week7' || mode === 'week5' || mode === 'three' || mode === 'day';
}

export interface CalendarWindow {
  mode: CalendarMode;
  anchor: string;
  start: string;
  end: string;
  focusStart: string;
  focusEnd: string;
  columns: number;
  rows: number;
  cells: CalendarCell[];
  rowDates: string[][];
  days: string[];
  half?: 'first' | 'second';
}

export function lastDayOfMonthIso(iso: string): string {
  const date = parseIsoDate(iso);
  if (!date) return iso;
  return toIsoDate(new Date(date.getFullYear(), date.getMonth() + 1, 0, 12));
}

export function shiftMonthClamped(iso: string, delta: number): string {
  const date = parseIsoDate(iso);
  if (!date) return iso;
  const target = new Date(date.getFullYear(), date.getMonth() + delta, 1, 12);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return toIsoDate(new Date(
    target.getFullYear(),
    target.getMonth(),
    Math.min(date.getDate(), lastDay),
    12,
  ));
}

function chunkRows(cells: CalendarCell[], columns: number): string[][] {
  const rows: string[][] = [];
  for (let index = 0; index < cells.length; index += columns) {
    rows.push(cells.slice(index, index + columns).map((cell) => cell.iso));
  }
  return rows;
}

function rangeCells(startIso: string, count: number, todayIso: string): CalendarCell[] {
  const cells: CalendarCell[] = [];
  for (let index = 0; index < count; index += 1) {
    const iso = addDays(startIso, index);
    cells.push({
      iso,
      day: Number(iso.slice(8, 10)),
      inMonth: true,
      isToday: iso === todayIso,
      isWeekend: weekdayIndex(iso) >= 5,
    });
  }
  return cells;
}

export function buildCalendarWindow(
  mode: CalendarMode,
  anchorIso: string,
  todayIso: string,
): CalendarWindow {
  const anchor = isValidIsoDate(anchorIso) ? anchorIso : (isValidIsoDate(todayIso) ? todayIso : anchorIso);
  const today = isValidIsoDate(todayIso) ? todayIso : anchor;

  if (mode === 'month') {
    const cells = buildMonthGrid(anchor, today);
    return {
      mode,
      anchor,
      start: cells[0]?.iso ?? anchor,
      end: cells[cells.length - 1]?.iso ?? anchor,
      focusStart: monthStart(anchor),
      focusEnd: lastDayOfMonthIso(anchor),
      columns: 7,
      rows: 6,
      cells,
      rowDates: chunkRows(cells, 7),
      days: cells.map((cell) => cell.iso),
    };
  }

  if (mode === 'half') {
    const day = Number(anchor.slice(8, 10));
    const firstHalf = day <= 15;
    const monthKey = anchor.slice(0, 7);
    const focusStart = `${monthKey}-${firstHalf ? '01' : '16'}`;
    const focusEnd = firstHalf ? `${monthKey}-15` : lastDayOfMonthIso(anchor);
    const gridStart = startOfWeek(focusStart);
    const rows = Math.floor(diffDays(gridStart, focusEnd) / 7) + 1;
    const cells: CalendarCell[] = [];
    for (let index = 0; index < rows * 7; index += 1) {
      const iso = addDays(gridStart, index);
      cells.push({
        iso,
        day: Number(iso.slice(8, 10)),
        inMonth: iso >= focusStart && iso <= focusEnd,
        isToday: iso === today,
        isWeekend: weekdayIndex(iso) >= 5,
      });
    }
    return {
      mode,
      anchor,
      start: gridStart,
      end: addDays(gridStart, rows * 7 - 1),
      focusStart,
      focusEnd,
      columns: 7,
      rows,
      cells,
      rowDates: chunkRows(cells, 7),
      days: cells.map((cell) => cell.iso),
      half: firstHalf ? 'first' : 'second',
    };
  }

  if (mode === 'week7' || mode === 'week5') {
    const start = startOfWeek(anchor);
    const count = mode === 'week5' ? 5 : 7;
    const cells = rangeCells(start, count, today);
    const end = addDays(start, count - 1);
    return {
      mode,
      anchor,
      start,
      end,
      focusStart: start,
      focusEnd: end,
      columns: count,
      rows: 1,
      cells,
      rowDates: [cells.map((cell) => cell.iso)],
      days: cells.map((cell) => cell.iso),
    };
  }

  if (mode === 'three') {
    const cells = rangeCells(anchor, 3, today);
    return {
      mode,
      anchor,
      start: anchor,
      end: addDays(anchor, 2),
      focusStart: anchor,
      focusEnd: addDays(anchor, 2),
      columns: 3,
      rows: 1,
      cells,
      rowDates: [cells.map((cell) => cell.iso)],
      days: cells.map((cell) => cell.iso),
    };
  }

  const cells = rangeCells(anchor, 1, today);
  return {
    mode: 'day',
    anchor,
    start: anchor,
    end: anchor,
    focusStart: anchor,
    focusEnd: anchor,
    columns: 1,
    rows: 1,
    cells,
    rowDates: [[anchor]],
    days: [anchor],
  };
}

export function shiftCalendarAnchor(
  mode: CalendarMode,
  anchorIso: string,
  delta: number,
): string {
  if (!Number.isFinite(delta) || delta === 0 || !isValidIsoDate(anchorIso)) return anchorIso;
  const steps = Math.trunc(delta);
  const direction = steps > 0 ? 1 : -1;
  const count = Math.abs(steps);
  switch (mode) {
    case 'month':
      return shiftMonthClamped(anchorIso, steps);
    case 'half': {
      let current = anchorIso;
      for (let index = 0; index < count; index += 1) {
        const day = Number(current.slice(8, 10));
        const monthKey = current.slice(0, 7);
        if (direction > 0) {
          current = day <= 15
            ? `${monthKey}-16`
            : `${shiftMonthClamped(`${monthKey}-01`, 1).slice(0, 7)}-01`;
        } else {
          current = day > 15
            ? `${monthKey}-01`
            : `${shiftMonthClamped(`${monthKey}-01`, -1).slice(0, 7)}-16`;
        }
      }
      return current;
    }
    case 'week7':
    case 'week5':
      return addDays(anchorIso, steps * 7);
    case 'three':
      return addDays(anchorIso, steps * 3);
    case 'day':
      return addDays(anchorIso, steps);
  }
}

export function clampDateToCalendarWindow(window: CalendarWindow, iso: string): string {
  if (!isValidIsoDate(iso)) return window.focusStart;
  if (iso >= window.focusStart && iso <= window.focusEnd) return iso;
  if (iso < window.focusStart) return window.focusStart;
  return window.focusEnd;
}

function formatWindowRange(startIso: string, endIso: string, chinese: boolean): string {
  if (startIso.slice(0, 4) === endIso.slice(0, 4)) {
    return formatRangeLabel(startIso, endIso, chinese);
  }
  const start = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  if (chinese && start && end) {
    return `${start.getFullYear()}年${start.getMonth() + 1}月${start.getDate()}日 – ${end.getFullYear()}年${end.getMonth() + 1}月${end.getDate()}日`;
  }
  if (start && end) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[start.getMonth()]} ${start.getDate()}, ${start.getFullYear()} – ${months[end.getMonth()]} ${end.getDate()}, ${end.getFullYear()}`;
  }
  return `${startIso} – ${endIso}`;
}

export function calendarWindowTitle(window: CalendarWindow, chinese: boolean): string {
  switch (window.mode) {
    case 'month':
      return formatMonthLabel(window.focusStart, chinese);
    case 'half': {
      const date = parseIsoDate(window.focusStart);
      if (!date) return window.focusStart;
      if (chinese) {
        return `${date.getFullYear()}年${date.getMonth() + 1}月 · ${window.half === 'first' ? '上半月' : '下半月'}`;
      }
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${months[date.getMonth()]} ${date.getFullYear()} · ${window.half === 'first' ? 'Days 1–15' : 'Second half'}`;
    }
    case 'day':
      return formatLongDate(window.anchor, chinese);
    default:
      return formatWindowRange(window.start, window.end, chinese);
  }
}

export function calendarNavLabels(
  mode: CalendarMode,
  chinese: boolean,
): { prev: string; next: string; today: string } {
  if (chinese) {
    switch (mode) {
      case 'month':
        return { prev: '上个月', next: '下个月', today: '回到本月' };
      case 'half':
        return { prev: '上一个半月', next: '下一个半月', today: '今天' };
      case 'week7':
      case 'week5':
        return { prev: '上一周', next: '下一周', today: '今天' };
      case 'three':
        return { prev: '前 3 天', next: '后 3 天', today: '今天' };
      case 'day':
        return { prev: '前一天', next: '后一天', today: '今天' };
    }
  }
  switch (mode) {
    case 'month':
      return { prev: 'Previous month', next: 'Next month', today: 'This month' };
    case 'half':
      return { prev: 'Previous half', next: 'Next half', today: 'Today' };
    case 'week7':
    case 'week5':
      return { prev: 'Previous week', next: 'Next week', today: 'Today' };
    case 'three':
      return { prev: 'Previous 3 days', next: 'Next 3 days', today: 'Today' };
    case 'day':
      return { prev: 'Previous day', next: 'Next day', today: 'Today' };
  }
}

export function taskOverlapsDateRange(
  task: Pick<TaskNode, 'start' | 'due'>,
  rangeStart: string,
  rangeEnd: string,
): boolean {
  if (rangeStart > rangeEnd) return false;
  const start = task.start && task.due && task.start <= task.due
    ? task.start
    : (task.due ?? task.start);
  const end = task.start && task.due && task.start <= task.due
    ? task.due
    : (task.due ?? task.start);
  if (!start || !end) return false;
  return start <= rangeEnd && end >= rangeStart;
}

export function calendarDayPosition(
  task: Pick<TaskNode, 'start' | 'due'>,
  iso: string,
): { index: number; total: number } | null {
  if (!task.start || !task.due || task.start >= task.due) return null;
  if (iso < task.start || iso > task.due) return null;
  return {
    index: diffDays(task.start, iso) + 1,
    total: diffDays(task.start, task.due) + 1,
  };
}
