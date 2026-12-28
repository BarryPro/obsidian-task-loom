import { isValidIsoDate } from './dates.ts';
import { isValidTaskLine } from './parser.ts';

const CHECKBOX_RE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([^\]])(\])/;
const DUE_TOKEN_RE = /\s*📅\s*\d{4}-\d{2}-\d{2}/gu;
const BLOCK_ID_RE = /(\s+\^[A-Za-z0-9-]+)\s*$/;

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

  const cleaned = withoutBlockId.replace(DUE_TOKEN_RE, '').replace(/\s+$/u, '');
  const updated = date === null ? cleaned : `${cleaned} 📅 ${date}`;
  return `${updated}${blockId}`;
}

export function rewriteLine(
  content: string,
  targetLineIndex: number,
  expectedLine: string,
  updater: (line: string) => string | null,
): string | null {
  if (targetLineIndex < 0) return null;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  let index = targetLineIndex;

  if (lines[index] !== expectedLine) {
    const matches: number[] = [];
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i] === expectedLine) matches.push(i);
    }
    if (matches.length !== 1) return null;
    index = matches[0] ?? -1;
  }

  const current = lines[index];
  if (index < 0 || current === undefined) return null;
  const next = updater(current);
  if (next === null) return null;
  lines[index] = next;
  return lines.join(eol);
}
