import type { BoardBucket, ThisWeekMode } from './types.ts';

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const THIS_WEEK_MODES: ThisWeekMode[] = [
  'calendar-week',
  'next-7',
  'next-14',
  'next-30',
];

export function parseIsoDate(iso: string): Date | null {
  if (!ISO_DATE_RE.test(iso)) return null;
  const [yearText, monthText, dayText] = iso.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function isValidIsoDate(iso: string): boolean {
  return parseIsoDate(iso) !== null;
}

export function toIsoDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayIso(now: Date = new Date()): string {
  return toIsoDate(now);
}

export function addDays(iso: string, days: number): string {
  const date = parseIsoDate(iso);
  if (!date) return iso;
  return toIsoDate(new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
    12,
    0,
    0,
    0,
  ));
}

export function diffDays(fromIso: string, toIso: string): number {
  const from = parseIsoDate(fromIso);
  const to = parseIsoDate(toIso);
  if (!from || !to) return 0;
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

/** Monday-based weekday index: Monday = 0, Sunday = 6. */
export function weekdayIndex(iso: string): number {
  const date = parseIsoDate(iso);
  if (!date) return 0;
  return (date.getDay() + 6) % 7;
}

export function startOfWeek(iso: string): string {
  return addDays(iso, -weekdayIndex(iso));
}

export function endOfWeek(iso: string): string {
  return addDays(iso, 6 - weekdayIndex(iso));
}

export function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function isStaleCalendarMonth(
  calendarMonth: string,
  today: string,
  tasks: { due: string | null; start?: string | null }[],
): boolean {
  if (!isValidIsoDate(calendarMonth) || !isValidIsoDate(today)) return false;
  const monthKey = calendarMonth.slice(0, 7);
  const todayKey = today.slice(0, 7);
  if (monthKey >= todayKey) return false;
  return !tasks.some((task) => {
    if (!task.due) return false;
    const start = task.start && task.start <= task.due ? task.start : task.due;
    return start.slice(0, 7) <= monthKey && task.due.slice(0, 7) >= monthKey;
  });
}

export function shiftMonth(monthIso: string, delta: number): string {
  const date = parseIsoDate(monthStart(monthIso));
  if (!date) return monthStart(isoFallback(monthIso));
  return toIsoDate(new Date(date.getFullYear(), date.getMonth() + delta, 1, 12));
}

function isoFallback(iso: string): string {
  return isValidIsoDate(iso) ? iso : todayIso();
}

export interface CalendarCell {
  iso: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
}

export function buildMonthGrid(monthIso: string, today: string): CalendarCell[] {
  const first = monthStart(monthIso);
  const gridStart = startOfWeek(first);
  const monthKey = first.slice(0, 7);
  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const iso = addDays(gridStart, i);
    cells.push({
      iso,
      day: Number(iso.slice(8, 10)),
      inMonth: iso.slice(0, 7) === monthKey,
      isToday: iso === today,
      isWeekend: weekdayIndex(iso) >= 5,
    });
  }
  return cells;
}

export function normalizeThisWeekMode(value: unknown): ThisWeekMode {
  return typeof value === 'string' && (THIS_WEEK_MODES as string[]).includes(value)
    ? value as ThisWeekMode
    : 'calendar-week';
}

export function thisWeekCutoff(
  today: string,
  mode: ThisWeekMode = 'calendar-week',
): string {
  switch (mode) {
    case 'next-7':
      return addDays(today, 6);
    case 'next-14':
      return addDays(today, 13);
    case 'next-30':
      return addDays(today, 29);
    case 'calendar-week':
      return endOfWeek(today);
  }
}

export function laterBucketStart(
  today: string,
  mode: ThisWeekMode = 'calendar-week',
): string {
  const afterCutoff = addDays(thisWeekCutoff(today, mode), 1);
  const afterTomorrow = addDays(today, 2);
  return afterCutoff < afterTomorrow ? afterTomorrow : afterCutoff;
}

export function boardBucket(
  task: { checked: boolean; due: string | null },
  today: string,
  thisWeekMode: ThisWeekMode = 'calendar-week',
): BoardBucket {
  if (task.checked) return 'done';
  if (!task.due) return 'no-date';
  if (task.due < today) return 'overdue';
  if (task.due === today) return 'today';
  if (task.due === addDays(today, 1)) return 'tomorrow';
  if (task.due <= thisWeekCutoff(today, thisWeekMode)) return 'this-week';
  return 'later';
}

export function bucketDropDate(
  bucket: BoardBucket,
  today: string,
  thisWeekMode: ThisWeekMode = 'calendar-week',
): string | null | undefined {
  switch (bucket) {
    case 'today':
      return today;
    case 'tomorrow':
      return addDays(today, 1);
    case 'this-week': {
      const weekEnd = endOfWeek(today);
      const cutoff = thisWeekCutoff(today, thisWeekMode);
      return thisWeekMode === 'calendar-week' && weekEnd === today
        ? addDays(today, 1)
        : cutoff;
    }
    case 'later':
      return laterBucketStart(today, thisWeekMode);
    case 'no-date':
      return null;
    default:
      return undefined;
  }
}

export function formatShortDate(iso: string): string {
  return iso.slice(5);
}

export function formatTaskSchedule(startIso: string, endIso: string): string {
  return startIso === endIso
    ? `📅 ${endIso}`
    : `⏳ ${startIso} 📅 ${endIso}`;
}

export function formatLongDate(iso: string, chinese: boolean): string {
  const date = parseIsoDate(iso);
  if (!date) return iso;
  if (chinese) {
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return `${date.getMonth() + 1}月${date.getDate()}日 ${weekdays[date.getDay()]}`;
  }
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[date.getMonth()]} ${date.getDate()}, ${weekdays[date.getDay()]}`;
}

export function formatMonthLabel(monthIso: string, chinese: boolean): string {
  const date = parseIsoDate(monthStart(monthIso));
  if (!date) return monthIso;
  if (chinese) return `${date.getFullYear()}年${date.getMonth() + 1}月`;
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${months[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatRangeLabel(startIso: string, endIso: string, chinese: boolean): string {
  const start = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  if (chinese && start && end) {
    return `${start.getMonth() + 1}月${start.getDate()}日 – ${end.getMonth() + 1}月${end.getDate()}日`;
  }
  if (chinese) {
    return `${startIso.slice(5).replace('-', '月')}日 – ${endIso.slice(5).replace('-', '月')}日`;
  }
  if (start && end) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[start.getMonth()]} ${start.getDate()} – ${months[end.getMonth()]} ${end.getDate()}`;
  }
  return `${startIso.slice(5)} – ${endIso.slice(5)}`;
}

export function weekdayShortLabels(chinese: boolean): string[] {
  if (chinese) return ['一', '二', '三', '四', '五', '六', '日'];
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
}

export function weekdayNarrowLabels(chinese: boolean): string[] {
  if (chinese) return ['一', '二', '三', '四', '五', '六', '日'];
  return ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
}
