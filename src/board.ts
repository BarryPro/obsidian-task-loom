import type { BoardBucket } from './types.ts';

export const BOARD_BUCKETS: BoardBucket[] = [
  'overdue',
  'today',
  'tomorrow',
  'this-week',
  'later',
  'no-date',
  'done',
];

const DEFAULT_LABELS: Record<BoardBucket, { zh: string; en: string }> = {
  overdue: { zh: '已逾期', en: 'Overdue' },
  today: { zh: '今天', en: 'Today' },
  tomorrow: { zh: '明天', en: 'Tomorrow' },
  'this-week': { zh: '本周', en: 'This week' },
  later: { zh: '以后', en: 'Later' },
  'no-date': { zh: '未排期', en: 'Unscheduled' },
  done: { zh: '已完成', en: 'Done' },
};

const RULES: Record<BoardBucket, { zh: string; en: string }> = {
  overdue: { zh: '截止日期早于今天。', en: 'Due before today.' },
  today: { zh: '截止日期是今天。', en: 'Due today.' },
  tomorrow: { zh: '截止日期是明天。', en: 'Due tomorrow.' },
  'this-week': { zh: '晚于明天，且不晚于“本周 / 以后”的分界日。', en: 'After tomorrow and on or before the week / later boundary.' },
  later: { zh: '晚于“本周 / 以后”的分界日。', en: 'After the week / later boundary.' },
  'no-date': { zh: '任务没有 📅 日期。', en: 'The task has no 📅 date.' },
  done: { zh: '任务已勾选完成。', en: 'The task is checked.' },
};

export function isBoardBucket(value: string): value is BoardBucket {
  return (BOARD_BUCKETS as string[]).includes(value);
}

export function defaultBoardBucketLabel(bucket: BoardBucket, chinese: boolean): string {
  const labels = DEFAULT_LABELS[bucket];
  return chinese ? labels.zh : labels.en;
}

export function boardBucketLabel(
  bucket: BoardBucket,
  overrides: Partial<Record<BoardBucket, string>> | undefined,
  chinese: boolean,
): string {
  const custom = overrides?.[bucket]?.trim();
  return custom || defaultBoardBucketLabel(bucket, chinese);
}

export function boardBucketRuleDescription(bucket: BoardBucket, chinese: boolean): string {
  const rule = RULES[bucket];
  return chinese ? rule.zh : rule.en;
}

export function normalizeBoardLabel(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 24);
}

export function normalizeBoardLabels(value: unknown): Partial<Record<BoardBucket, string>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Partial<Record<BoardBucket, string>> = {};
  for (const bucket of BOARD_BUCKETS) {
    const raw = (value as Record<string, unknown>)[bucket];
    if (typeof raw !== 'string') continue;
    const label = normalizeBoardLabel(raw);
    if (label) result[bucket] = label;
  }
  return result;
}
