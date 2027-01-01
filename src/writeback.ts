import { isValidIsoDate } from './dates.ts';
import { countIndent, isValidTaskLine } from './parser.ts';
import {
  applyQuadrantToLine,
  removeQuadrantFromLine,
} from './quadrant.ts';
import type { QuadrantId } from './quadrant.ts';
import {
  formatTimeToken,
  hasMultiDayDateRange,
  normalizeEndTimeText,
  normalizeTimeText,
  parseTaskTimePrefix,
  timeToMinutes,
} from './time.ts';

const CHECKBOX_RE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([^\]])(\])/;
const DATE_TOKEN_RE = /\s*(?:📅|⏳|🛫)\s*\d{4}-\d{2}-\d{2}/gu;
const BLOCK_ID_RE = /(\s+\^[A-Za-z0-9-]+)\s*$/;
const INDENT_RE = /^[ \t]*/;
const TASK_HEAD_RE = /^(\s*(?:[-*+]|\d+[.)])\s+\[[^\]]\])\s*(.*)$/;

export function toggleCheckboxInLine(line: string, checked?: boolean): string | null {
  if (!isValidTaskLine(line)) return null;
  const match = CHECKBOX_RE.exec(line);
  if (!match) return null;
  const current = (match[2] ?? ' ').toLowerCase() === 'x';
  const target = checked ?? !current;
  return line.replace(CHECKBOX_RE, (_whole, prefix: string, _status: string, suffix: string) => {
    return `${prefix}${target ? 'x' : ' '}${suffix}`;
  });
}

export function setDueDateInLine(line: string, date: string | null): string | null {
  if (!isValidTaskLine(line)) return null;
  if (date !== null && !isValidIsoDate(date)) return null;

  const blockIdMatch = BLOCK_ID_RE.exec(line);
  const blockId = blockIdMatch?.[1] ?? '';
  const withoutBlockId = blockIdMatch
    ? line.slice(0, line.length - blockIdMatch[0].length)
    : line;

  const cleaned = withoutBlockId.replace(DATE_TOKEN_RE, '').replace(/\s+$/u, '');
  const updated = date === null ? cleaned : `${cleaned} 📅 ${date}`;
  return `${updated}${blockId}`;
}

export function setDateRangeInLine(
  line: string,
  startDate: string | null,
  endDate: string | null,
): string | null {
  if (!isValidTaskLine(line)) return null;
  if (startDate !== null && !isValidIsoDate(startDate)) return null;
  if (endDate !== null && !isValidIsoDate(endDate)) return null;

  const blockIdMatch = BLOCK_ID_RE.exec(line);
  const blockId = blockIdMatch?.[1] ?? '';
  const withoutBlockId = blockIdMatch
    ? line.slice(0, line.length - blockIdMatch[0].length)
    : line;
  const cleaned = withoutBlockId.replace(DATE_TOKEN_RE, '').replace(/\s+$/u, '');

  if (endDate === null) {
    if (startDate !== null) return null;
    return `${cleaned}${blockId}`;
  }

  if (startDate !== null) {
    if (startDate > endDate) return null;
    if (startDate < endDate) {
      return `${cleaned} ⏳ ${startDate} 📅 ${endDate}${blockId}`;
    }
  }
  return `${cleaned} 📅 ${endDate}${blockId}`;
}

export function setTimeInLine(
  line: string,
  start: string | null,
  end: string | null = null,
): string | null {
  if (!isValidTaskLine(line)) return null;
  const match = TASK_HEAD_RE.exec(line);
  if (!match) return null;
  const head = match[1] ?? '';
  const body = match[2] ?? '';
  const prefix = parseTaskTimePrefix(body);
  const rest = prefix ? body.slice(prefix.length).trimStart() : body.trimStart();

  if (start === null) {
    return rest ? `${head} ${rest}` : head;
  }

  const normalizedStart = normalizeTimeText(start);
  if (!normalizedStart) return null;
  let normalizedEnd: string | null = null;
  if (end !== null) {
    normalizedEnd = normalizeEndTimeText(end);
    if (!normalizedEnd) return null;
    const startMinutes = timeToMinutes(normalizedStart);
    const endMinutes = timeToMinutes(normalizedEnd);
    const allowOvernight = hasMultiDayDateRange(line);
    if (
      startMinutes === null
      || endMinutes === null
      || (!allowOvernight && endMinutes <= startMinutes)
    ) {
      return null;
    }
  }

  const token = formatTimeToken(normalizedStart, normalizedEnd);
  return rest ? `${head} ${token} ${rest}` : `${head} ${token}`;
}

export interface SchedulePatch {
  startDate: string | null;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
}

export function setScheduleInLine(
  line: string,
  patch: SchedulePatch,
): string | null {
  let next = line;
  if (patch.startDate !== null || patch.endDate !== null || line.match(/(?:📅|⏳|🛫)/u)) {
    const dated = setDateRangeInLine(next, patch.startDate, patch.endDate);
    if (dated === null) return null;
    next = dated;
  }
  return setTimeInLine(next, patch.startTime, patch.endTime);
}

export function setQuadrantInLine(
  line: string,
  quadrant: QuadrantId,
  defaultUrgent: boolean,
): string | null {
  if (!isValidTaskLine(line)) return null;
  return applyQuadrantToLine(line, quadrant, defaultUrgent);
}

export function clearQuadrantInLine(line: string): string | null {
  if (!isValidTaskLine(line)) return null;
  return removeQuadrantFromLine(line);
}

export function rewriteLine(
  content: string,
  targetLineIndex: number,
  expectedLine: string,
  updater: (line: string) => string | null,
): string | null {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const index = locateLine(lines, targetLineIndex, expectedLine);
  if (index < 0) return null;
  const current = lines[index];
  if (current === undefined) return null;
  const next = updater(current);
  if (next === null) return null;
  lines[index] = next;
  return lines.join(eol);
}

export function removeTaskBlock(
  content: string,
  targetLineIndex: number,
  expectedLine: string,
): string | null {
  return extractTaskBlock(content, targetLineIndex, expectedLine)?.content ?? null;
}

export function extractTaskBlock(
  content: string,
  targetLineIndex: number,
  expectedLine: string,
): { content: string; block: string[] } | null {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const index = locateLine(lines, targetLineIndex, expectedLine);
  if (index < 0) return null;
  const target = lines[index];
  if (target === undefined || !isValidTaskLine(target)) return null;

  const baseIndent = countIndent(INDENT_RE.exec(target)?.[0] ?? '');
  let lastIncluded = index;
  let scan = index + 1;
  while (scan < lines.length) {
    const line = lines[scan] ?? '';
    if (line.trim() === '') {
      scan += 1;
      continue;
    }
    const indent = countIndent(INDENT_RE.exec(line)?.[0] ?? '');
    if (indent <= baseIndent) break;
    lastIncluded = scan;
    scan += 1;
  }

  return {
    content: [...lines.slice(0, index), ...lines.slice(lastIncluded + 1)].join(eol),
    block: lines.slice(index, lastIncluded + 1),
  };
}

function locateLine(
  lines: string[],
  targetLineIndex: number,
  expectedLine: string,
): number {
  if (targetLineIndex < 0) return -1;
  let index = targetLineIndex;
  if (lines[index] !== expectedLine) {
    const matches: number[] = [];
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i] === expectedLine) matches.push(i);
    }
    if (matches.length !== 1) return -1;
    index = matches[0] ?? -1;
  }
  if (index < 0 || lines[index] === undefined) return -1;
  return index;
}
