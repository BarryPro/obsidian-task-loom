export type ViewMode = 'list' | 'board' | 'calendar' | 'timeline';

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

export interface TaskLoomSettings {
  projectsFolder: string;
  excludedFolders: string[];
  scanMode: ScanMode;
  thisWeekMode: ThisWeekMode;
  boardLabels: Partial<Record<BoardBucket, string>>;
  openMode: OpenFileMode;
  touchDrag: boolean;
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
};

export interface ProjectInfo {
  name: string;
  path: string;
  homeNotePath: string | null;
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
  project: string;
  projectPath: string;
  noteTitle: string;
  section: string;
  sectionPath: string[];
  parentId: string | null;
  children: string[];
  depth: number;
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
  timelineOffsetWeeks: number;
  collapsedIds: string[];
}

export interface TaskUpdateResult {
  ok: boolean;
  reason?: string;
}
