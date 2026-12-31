export const DAY_PLAN_MINUTES_PER_DAY = 24 * 60;
export const DAY_PLAN_DEFAULT_MINUTES = 30;
export const DAY_PLAN_MIN_MINUTES = 15;
export const DAY_PLAN_SNAP_MINUTES = 15;
export const DAY_PLAN_MAX_END_MINUTES = 1439;
export const DAY_PLAN_DEFAULT_START_HOUR = 0;
export const DAY_PLAN_DEFAULT_END_HOUR = 24;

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

export function parseTaskTimePrefix(text: string): TaskTimePrefix | null {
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
  if (end === null || startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
    return { start, end: null, length: startLength };
  }
  return { start, end, length: match[0].length };
}

export function parseTaskTime(text: string): TaskTime {
  const prefix = parseTaskTimePrefix(text);
  return {
    start: prefix?.start ?? null,
    end: prefix?.end ?? null,
  };
}

export function stripTimePrefix(text: string): string {
  const prefix = parseTaskTimePrefix(text);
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

export function normalizeDayPlanStartHour(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DAY_PLAN_DEFAULT_START_HOUR;
  return Math.max(0, Math.min(23, Math.trunc(parsed)));
}

export function normalizeDayPlanEndHour(value: unknown, startHour = DAY_PLAN_DEFAULT_START_HOUR): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  const end = Number.isFinite(parsed)
    ? Math.max(1, Math.min(24, Math.trunc(parsed)))
    : DAY_PLAN_DEFAULT_END_HOUR;
  const safeStart = normalizeDayPlanStartHour(startHour);
  return end > safeStart ? end : Math.min(24, safeStart + 1);
}

export function normalizeDayPlanHours(
  startValue: unknown,
  endValue: unknown,
): { startHour: number; endHour: number } {
  const startHour = normalizeDayPlanStartHour(startValue);
  const endHour = normalizeDayPlanEndHour(endValue, startHour);
  return { startHour, endHour };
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
