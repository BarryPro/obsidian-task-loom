export const DAY_PLAN_MINUTES_PER_DAY = 24 * 60;
export const DAY_PLAN_DEFAULT_MINUTES = 30;
export const DAY_PLAN_MIN_MINUTES = 15;
export const DAY_PLAN_SNAP_MINUTES = 15;
export const DAY_PLAN_MAX_END_MINUTES = 1439;
export const DAY_PLAN_DEFAULT_ACTIVE_START = '08:00';
export const DAY_PLAN_DEFAULT_ACTIVE_END = '24:00';

export const DAY_PLAN_DURATION_OPTIONS = [15, 30, 45, 60, 90, 120];

const TIME_TEXT_RE = /^(\d{1,2}):(\d{2})(?::\d{2})?$/;
const TIME_PREFIX_RE = /^(\d{1,2}):(\d{2})(?:\s*[-–—~～]\s*(\d{1,2}):(\d{2}))?(?=\s|$)/u;

export interface TaskTime {
  start: string | null;
  end: string | null;
}

export interface TaskTimePrefix extends TaskTime {
  length: number;
}

export function normalizeTimeText(raw: string): string | null {
  const match = TIME_TEXT_RE.exec(raw.trim());
  if (!match?.[1] || !match[2]) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function normalizeEndTimeText(raw: string): string | null {
  if (raw.trim() === '24:00') return '24:00';
  return normalizeTimeText(raw);
}

export function timeToMinutes(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '24:00') return DAY_PLAN_MINUTES_PER_DAY;
  const normalized = normalizeTimeText(trimmed);
  if (!normalized) return null;
  const [hourText, minuteText] = normalized.split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  return hour * 60 + minute;
}

export function minutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(DAY_PLAN_MINUTES_PER_DAY, Math.round(minutes)));
  if (clamped === DAY_PLAN_MINUTES_PER_DAY) return '24:00';
  const hour = Math.floor(clamped / 60);
  const minute = clamped % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function snapMinutes(minutes: number, step: number = DAY_PLAN_SNAP_MINUTES): number {
  const safeStep = Math.max(1, Math.round(step));
  return Math.round(minutes / safeStep) * safeStep;
}

export function clampMinutes(minutes: number, min = 0, max = DAY_PLAN_MAX_END_MINUTES): number {
  return Math.max(min, Math.min(max, Math.round(minutes)));
}

export function parseTaskTimePrefix(
  text: string,
  allowOvernight = false,
): TaskTimePrefix | null {
  const match = TIME_PREFIX_RE.exec(text);
  if (!match?.[1] || !match[2]) return null;
  const start = normalizeTimeText(`${match[1]}:${match[2]}`);
  if (!start) return null;
  const startLength = match[1].length + 1 + match[2].length;
  if (match[3] === undefined || match[4] === undefined) {
    return { start, end: null, length: startLength };
  }
  const end = normalizeEndTimeText(`${match[3]}:${match[4]}`);
  const startMinutes = timeToMinutes(start);
  const endMinutes = end === null ? null : timeToMinutes(end);
  if (
    end === null
    || startMinutes === null
    || endMinutes === null
    || (!allowOvernight && endMinutes <= startMinutes)
  ) {
    return { start, end: null, length: startLength };
  }
  return { start, end, length: match[0].length };
}

export function parseTaskTime(text: string): TaskTime {
  const prefix = parseTaskTimePrefix(text, hasMultiDayDateRange(text));
  return {
    start: prefix?.start ?? null,
    end: prefix?.end ?? null,
  };
}

export function hasMultiDayDateRange(text: string): boolean {
  const startMatch = /(?:⏳|🛫)\s*(\d{4}-\d{2}-\d{2})/u.exec(text);
  const dueMatch = /📅\s*(\d{4}-\d{2}-\d{2})/u.exec(text);
  const start = startMatch?.[1] ?? null;
  const due = dueMatch?.[1] ?? null;
  return Boolean(start && due && start < due);
}

export function stripTimePrefix(text: string, allowOvernight = false): string {
  const prefix = parseTaskTimePrefix(text, allowOvernight);
  if (!prefix) return text;
  return text.slice(prefix.length).trimStart();
}

export function formatTimeToken(start: string, end?: string | null): string {
  const normalizedStart = normalizeTimeText(start) ?? start;
  if (!end) return normalizedStart;
  const normalizedEnd = normalizeEndTimeText(end) ?? end;
  return `${normalizedStart}–${normalizedEnd}`;
}

export function endTimeFor(start: string, durationMinutes: number): string {
  const startMinutes = timeToMinutes(start);
  if (startMinutes === null) return start;
  const duration = Math.max(DAY_PLAN_MIN_MINUTES, Math.round(durationMinutes));
  return minutesToTime(Math.min(DAY_PLAN_MAX_END_MINUTES, startMinutes + duration));
}

export function toTimeInputValue(time: string): string {
  const normalized = normalizeEndTimeText(time);
  if (!normalized) return '';
  return normalized === '24:00' ? '23:59' : normalized;
}

export interface DayPlanActiveRange {
  start: string;
  end: string;
}

export function parseDayPlanActiveStart(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return normalizeTimeText(value);
}

export function parseDayPlanActiveEnd(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '24:00' || trimmed === '24:0') return '24:00';
  const normalized = normalizeTimeText(trimmed);
  if (normalized === null) return null;
  return normalized === '00:00' ? '24:00' : normalized;
}

export function normalizeDayPlanActiveRange(
  startValue: unknown,
  endValue: unknown,
  fallback: DayPlanActiveRange = {
    start: DAY_PLAN_DEFAULT_ACTIVE_START,
    end: DAY_PLAN_DEFAULT_ACTIVE_END,
  },
): DayPlanActiveRange {
  const start = parseDayPlanActiveStart(startValue) ?? fallback.start;
  let end = parseDayPlanActiveEnd(endValue) ?? fallback.end;
  const startMinutes = timeToMinutes(start) ?? 8 * 60;
  const endMinutes = timeToMinutes(end) ?? DAY_PLAN_MINUTES_PER_DAY;
  if (endMinutes <= startMinutes) {
    end = minutesToTime(Math.min(DAY_PLAN_MINUTES_PER_DAY, startMinutes + 60));
  }
  return { start, end };
}

export function resolveDayPlanActiveMinutes(
  startValue: unknown,
  endValue: unknown,
): { startMin: number; endMin: number } {
  const range = normalizeDayPlanActiveRange(startValue, endValue);
  return {
    startMin: timeToMinutes(range.start) ?? 8 * 60,
    endMin: timeToMinutes(range.end) ?? DAY_PLAN_MINUTES_PER_DAY,
  };
}

export function migrateLegacyDayPlanHours(
  startValue: unknown,
  endValue: unknown,
): DayPlanActiveRange | null {
  const hasStart = typeof startValue === 'number' && Number.isFinite(startValue);
  const hasEnd = typeof endValue === 'number' && Number.isFinite(endValue);
  if (!hasStart && !hasEnd) return null;
  const rawStart = hasStart ? Math.max(0, Math.min(23, Math.trunc(startValue))) : 8;
  const rawEnd = hasEnd ? Math.max(1, Math.min(24, Math.trunc(endValue))) : 24;
  if (rawStart === 0 && rawEnd === 24) {
    return { start: DAY_PLAN_DEFAULT_ACTIVE_START, end: DAY_PLAN_DEFAULT_ACTIVE_END };
  }
  const end = rawEnd === 24 ? '24:00' : `${String(rawEnd).padStart(2, '0')}:00`;
  return normalizeDayPlanActiveRange(`${String(rawStart).padStart(2, '0')}:00`, end);
}

export function normalizeDayPlanDefaultMinutes(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DAY_PLAN_DEFAULT_MINUTES;
  return DAY_PLAN_DURATION_OPTIONS.includes(parsed) ? parsed : DAY_PLAN_DEFAULT_MINUTES;
}

export function defaultStartForDate(date: string, today: string, now: Date = new Date()): string {
  if (date !== today) return '09:00';
  const minutes = now.getHours() * 60 + now.getMinutes();
  const snapped = Math.ceil(minutes / 30) * 30;
  return minutesToTime(Math.min(23 * 60 + 30, Math.max(0, snapped)));
}
