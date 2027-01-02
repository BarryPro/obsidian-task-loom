export type ViewMode =
  | 'list'
  | 'board'
  | 'calendar'
  | 'timeline'
  | 'matrix'
  | 'quarter'
  | 'year';

export type ScanMode = 'project-home' | 'all-notes';

export type BoardBucket =
  | 'overdue'
  | 'today'
  | 'tomorrow'
  | 'this-week'
  | 'later'
  | 'no-date'
  | 'done';

export type ThisWeekMode = 'calendar-week' | 'next-7' | 'next-14' | 'next-30';

export type OpenFileMode = 'drawer' | 'tab';

export type DailyNotesRange = 'recent-7' | 'recent-14' | 'recent-30' | 'recent-90' | 'all';

export type CalendarMode = 'month' | 'half' | 'week7' | 'week5' | 'three' | 'day';

export type TaskSource = 'project' | 'daily';

export type DailyTaskKind = 'todo' | 'thino' | 'note';

export const DAILY_GROUP = '__daily__';

export function projectDisplayName(project: string, chinese: boolean): string {
  if (project !== DAILY_GROUP) return project;
  return chinese ? '日报与 Thino' : 'Daily & Thino';
}

export interface TaskLoomSettings {
  projectsFolder: string;
  excludedFolders: string[];
  scanMode: ScanMode;
  thisWeekMode: ThisWeekMode;
  boardLabels: Partial<Record<BoardBucket, string>>;
  openMode: OpenFileMode;
  touchDrag: boolean;
  dailyNotesEnabled: boolean;
  dailyNotesFolder: string;
  dailyNotesRange: DailyNotesRange;
  dailyNotesThino: boolean;
  dailyNotesLogseq: boolean;
  calendarHideCompleted: boolean;
  dayPlanActiveStart: string;
  dayPlanActiveEnd: string;
  dayPlanDefaultMinutes: number;
  quadrantUrgentDays: number;
  quadrantMaxItems: number;
}

export const DEFAULT_PROJECTS_FOLDER = '1-Projects 项目';

export const DEFAULT_SETTINGS: TaskLoomSettings = {
  projectsFolder: DEFAULT_PROJECTS_FOLDER,
  excludedFolders: [
    '5-Template 模板',
    '2-Areas 领域/260-Finance 财务',
    '2-Areas 领域/280-Relationship 人脉',
  ],
  scanMode: 'project-home',
  thisWeekMode: 'calendar-week',
  boardLabels: {},
  openMode: 'drawer',
  touchDrag: true,
  dailyNotesEnabled: true,
  dailyNotesFolder: '',
  dailyNotesRange: 'recent-30',
  dailyNotesThino: true,
  dailyNotesLogseq: true,
  calendarHideCompleted: false,
  dayPlanActiveStart: '08:00',
  dayPlanActiveEnd: '24:00',
  dayPlanDefaultMinutes: 30,
  quadrantUrgentDays: 7,
  quadrantMaxItems: 8,
};

export interface ProjectInfo {
  name: string;
  path: string;
  homeNotePath: string | null;
  kind?: TaskSource;
}

export interface TaskNode {
  id: string;
  filePath: string;
  line: number;
  rawLine: string;
  indent: number;
  status: string;
  checked: boolean;
  text: string;
  displayText: string;
  due: string | null;
  start: string | null;
  completedDate?: string | null;
  timeStart: string | null;
  timeEnd: string | null;
  project: string;
  projectPath: string;
  noteTitle: string;
  section: string;
  sectionPath: string[];
  parentId: string | null;
  children: string[];
  depth: number;
  source: TaskSource;
  dailyKind?: DailyTaskKind;
  dailyDate?: string;
  memoTime?: string;
  memoText?: string;
}

export interface ParsedNote {
  path: string;
  project: string;
  noteTitle: string;
  tasks: TaskNode[];
}

export interface GalleryState {
  viewMode: ViewMode;
  projectFilter: string;
  showCompleted: boolean;
  showBacklog?: boolean;
  calendarMonth: string | null;
  selectedDate?: string | null;
  calendarMode?: CalendarMode;
  calendarAnchor?: string | null;
  timelineOffsetWeeks: number;
  quarterAnchor?: string | null;
  yearAnchor?: string | null;
  yearScope?: 'full' | 'h1' | 'h2';
  collapsedIds: string[];
}

export interface TaskUpdateResult {
  ok: boolean;
  reason?: string;
}
