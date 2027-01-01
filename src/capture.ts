import { TASK_LINE_RE } from './parser.ts';
import { formatTaskSchedule, isValidIsoDate } from './dates.ts';

export interface ThinoMemoInput {
  time: string;
  text: string;
  asTask: boolean;
}

export interface CaptureTextParts {
  first: string;
  rest: string[];
}

export function splitCaptureText(raw: string): CaptureTextParts {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd());
  while (lines.length > 0 && lines[lines.length - 1]?.trim() === '') lines.pop();
  while (lines.length > 0 && lines[0]?.trim() === '') lines.shift();
  const first = (lines[0] ?? '').trim();
  return { first, rest: lines.slice(1) };
}

function eolOf(content: string): string {
  return content.includes('\r\n') ? '\r\n' : '\n';
}

function trimTrailingNewlines(content: string): string {
  return content.replace(/(?:\r?\n)+$/, '');
}

function appendBlock(content: string, block: string[]): string {
  const eol = eolOf(content);
  const body = trimTrailingNewlines(content);
  if (!body) return `${block.join(eol)}${eol}`;
  return `${body}${eol}${eol}${block.join(eol)}${eol}`;
}

export function appendThinoMemo(content: string, input: ThinoMemoInput): string {
  const { first, rest } = splitCaptureText(input.text);
  const body = first || '';
  const block: string[] = [];
  if (input.asTask) {
    block.push(`- ${input.time}`);
    block.push(`\t- [ ] ${body}`.trimEnd());
    for (const line of rest) block.push(line.trim() ? `\t  ${line}` : '\t');
  } else {
    block.push(`- ${input.time} ${body}`.trimEnd());
    for (const line of rest) block.push(line.trim() ? `\t${line}` : '\t');
  }
  return appendBlock(content, block);
}

export function insertAfterHeading(
  content: string,
  heading: RegExp,
  block: string[],
): string | null {
  const eol = eolOf(content);
  const lines = content.split(/\r?\n/);
  const headingIndex = lines.findIndex((line) => heading.test(line));
  if (headingIndex < 0) return null;
  let insertAt = headingIndex + 1;
  if ((lines[insertAt] ?? '').trim() !== '') {
    lines.splice(insertAt, 0, '');
    insertAt += 1;
  }
  while (insertAt < lines.length && (lines[insertAt] ?? '').trim() === '') insertAt += 1;
  lines.splice(insertAt, 0, ...block, '');
  return lines.join(eol);
}

export function insertDailyTodoTask(
  content: string,
  text: string,
  heading: RegExp = /^#{2,6}\s+.*Logseq\s*&\s*#Todo\b/i,
): string {
  const { first, rest } = splitCaptureText(text);
  const block = [`- [ ] ${first}`.trimEnd()];
  for (const line of rest) block.push(line.trim() ? `\t${line}` : '\t');
  return insertDailyTaskBlock(content, block, heading);
}

export function insertDailyTaskBlock(
  content: string,
  block: string[],
  heading: RegExp = /^#{2,6}\s+.*Logseq\s*&\s*#Todo\b/i,
): string {
  const inserted = insertAfterHeading(content, heading, block);
  if (inserted !== null) return inserted;
  return appendBlock(content, ['### Logseq & #Todo', '', ...block]);
}

export function insertDailyScheduledTask(
  content: string,
  title: string,
  start: string,
  end: string,
): string {
  const first = title.trim();
  let markers = '';
  if (isValidIsoDate(start) && isValidIsoDate(end)) {
    const rangeStart = start <= end ? start : end;
    const rangeEnd = start <= end ? end : start;
    markers = formatTaskSchedule(rangeStart, rangeEnd);
  }
  return insertDailyTodoTask(content, `${first}${markers ? ` ${markers}` : ''}`.trimEnd());
}

function countTopLevelTasks(lines: string[], start: number, end: number): number {
  let count = 0;
  let fence: string | null = null;
  for (let index = start; index < end; index += 1) {
    const line = lines[index] ?? '';
    const trimmed = line.trimStart();
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch?.[1]) {
      const char = fenceMatch[1].charAt(0);
      if (fence === null) fence = char;
      else if (char === fence[0]) fence = null;
      continue;
    }
    if (fence) continue;
    const taskMatch = TASK_LINE_RE.exec(line);
    if (taskMatch && (taskMatch[1] ?? '').length === 0) count += 1;
  }
  return count;
}

function insertAtSectionEnd(
  content: string,
  start: number,
  end: number,
  block: string[],
): string {
  const eol = eolOf(content);
  const lines = content.split(/\r?\n/);
  let insertAt = end;
  while (insertAt > start && (lines[insertAt - 1] ?? '').trim() === '') insertAt -= 1;
  if (insertAt >= lines.length) {
    if (lines[insertAt - 1]?.trim() !== '') lines.push('');
    lines.push(...block);
    return `${trimTrailingNewlines(lines.join(eol))}${eol}`;
  }
  const needsTrailingBlank = (lines[insertAt] ?? '').trim() !== '';
  lines.splice(
    insertAt,
    0,
    '',
    ...block,
    ...(needsTrailingBlank ? [''] : []),
  );
  return lines.join(eol);
}

export interface ProjectRequirementSchedule {
  start: string;
  end: string;
}

export function insertProjectRequirement(
  content: string,
  text: string,
  schedule?: ProjectRequirementSchedule,
): string {
  const { first, rest } = splitCaptureText(text);
  let markers = '';
  if (
    schedule
    && isValidIsoDate(schedule.start)
    && isValidIsoDate(schedule.end)
  ) {
    const start = schedule.start <= schedule.end ? schedule.start : schedule.end;
    const end = schedule.start <= schedule.end ? schedule.end : schedule.start;
    markers = formatTaskSchedule(start, end);
  }
  const block = [`- [ ] ${first}${markers ? ` ${markers}` : ''}`.trimEnd()];
  for (const line of rest) block.push(line.trim() ? `  ${line}` : '');
  const lines = content.split(/\r?\n/);
  const sections: { start: number; end: number; count: number }[] = [];
  const headings: number[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (/^##\s+/.test(lines[index] ?? '')) headings.push(index);
  }
  for (let index = 0; index < headings.length; index += 1) {
    const start = headings[index] ?? 0;
    const end = headings[index + 1] ?? lines.length;
    sections.push({
      start,
      end,
      count: countTopLevelTasks(lines, start + 1, end),
    });
  }
  sections.sort((a, b) => b.count - a.count);
  const best = sections[0];
  if (best && best.count > 0) {
    return insertAtSectionEnd(content, best.start, best.end, block);
  }
  return appendBlock(content, block);
}

export function fillDailyTemplate(
  template: string,
  dateIso: string,
  time: string,
): string {
  return template
    .replace(/\{\{date:YYYY-MM-DD\}\}/g, dateIso)
    .replace(/\{\{date\}\}/g, dateIso)
    .replace(/\{\{time:HH:mm\}\}/g, time)
    .replace(/\{\{time\}\}/g, time);
}

export function defaultDailySkeleton(dateIso: string): string {
  return [
    '---',
    '---',
    '',
    `# ${dateIso}`,
    '',
    '### Logseq & #Todo',
    '',
  ].join('\n');
}
