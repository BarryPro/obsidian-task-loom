import { Notice, Plugin, TFile } from 'obsidian';
import type { WorkspaceItem, WorkspaceLeaf } from 'obsidian';
import { normalizeBoardLabels } from './board.ts';
import {
  bucketDropDate,
  isValidIsoDate,
  normalizeThisWeekMode,
  todayIso,
} from './dates.ts';
import { t } from './i18n.ts';
import { normalizeOpenFileMode, shouldOpenInDrawer } from './open-mode.ts';
import type { OpenFileMode } from './open-mode.ts';
import { TaskStore } from './store.ts';
import { TaskLoomSettingTab } from './settings.ts';
import {
  DEFAULT_PROJECTS_FOLDER,
  DEFAULT_SETTINGS,
} from './types.ts';
import type {
  BoardBucket,
  ProjectInfo,
  TaskLoomSettings,
  TaskNode,
} from './types.ts';
import { TaskLoomView, VIEW_TYPE_TASK_LOOM } from './view.ts';
import { rewriteLine, setDueDateInLine, toggleCheckboxInLine } from './writeback.ts';

function cloneDefaults(): TaskLoomSettings {
  return {
    ...DEFAULT_SETTINGS,
    excludedFolders: [...DEFAULT_SETTINGS.excludedFolders],
    boardLabels: { ...DEFAULT_SETTINGS.boardLabels },
  };
}

export default class TaskLoomPlugin extends Plugin {
  settings: TaskLoomSettings = cloneDefaults();
  store!: TaskStore;
  readonly views = new Set<TaskLoomView>();
  private drawerLeaf: WorkspaceLeaf | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.store = new TaskStore(
      this.app,
      () => this.settings,
      () => this.refreshViews(),
    );

    this.registerView(
      VIEW_TYPE_TASK_LOOM,
      (leaf) => new TaskLoomView(leaf, this),
    );
    this.addRibbonIcon('list-checks', 'Task Loom', () => {
      void this.activateView();
    });
    this.addCommand({
      id: 'open-view',
      name: t('打开项目任务视图', 'Open project tasks view'),
      callback: () => {
        void this.activateView();
      },
    });
    this.addCommand({
      id: 'refresh',
      name: t('重新读取项目任务', 'Reload project tasks'),
      callback: () => {
        void this.store.rebuild();
      },
    });
    this.addSettingTab(new TaskLoomSettingTab(this.app, this));

    this.registerEvent(
      this.app.metadataCache.on('changed', (file) => {
        this.store.queueMetadataChange(file);
      }),
    );
    this.registerEvent(
      this.app.vault.on('create', (file) => {
        this.store.queuePathChange(file.path);
      }),
    );
    this.registerEvent(
      this.app.vault.on('delete', (file) => {
        this.store.queuePathChange(file.path);
      }),
    );
    this.registerEvent(
      this.app.vault.on('rename', (file, oldPath) => {
        this.store.queuePathChange(file.path);
        this.store.queuePathChange(oldPath);
      }),
    );

    void this.store.rebuild();
  }

  onunload(): void {
    this.store?.dispose();
  }

  async activateView(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_TASK_LOOM);
    const existingLeaf = existing[0];
    if (existingLeaf) {
      await this.app.workspace.revealLeaf(existingLeaf);
      return;
    }
    const leaf = this.app.workspace.getLeaf('tab');
    await leaf.setViewState({ type: VIEW_TYPE_TASK_LOOM, active: true });
    await this.app.workspace.revealLeaf(leaf);
  }

  async toggleTask(task: TaskNode): Promise<boolean> {
    const target = !task.checked;
    return this.updateTaskLine(
      task,
      (line) => toggleCheckboxInLine(line, target),
      t('更新完成状态失败', 'Could not update completion'),
    );
  }

  async setTaskDue(task: TaskNode, date: string | null): Promise<boolean> {
    if (date !== null && !isValidIsoDate(date)) {
      new Notice(t('日期格式无效。', 'Invalid date.'));
      return false;
    }
    return this.updateTaskLine(
      task,
      (line) => setDueDateInLine(line, date),
      t('更新日期失败', 'Could not update date'),
    );
  }

  async setTasksDue(tasks: TaskNode[], date: string): Promise<boolean> {
    if (!isValidIsoDate(date)) {
      new Notice(t('日期格式无效。', 'Invalid date.'));
      return false;
    }
    const unique = new Map<string, TaskNode>();
    for (const task of tasks) unique.set(task.id, task);
    const byFile = new Map<string, TaskNode[]>();
    for (const task of unique.values()) {
      const entries = byFile.get(task.filePath) ?? [];
      entries.push(task);
      byFile.set(task.filePath, entries);
    }
    try {
      for (const [filePath, fileTasks] of byFile) {
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof TFile)) {
          new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
          return false;
        }
        await this.app.vault.process(file, (content) => {
          let next = content;
          for (const task of fileTasks) {
            const updated = rewriteLine(
              next,
              task.line,
              task.rawLine,
              (line) => setDueDateInLine(line, date),
            );
            if (updated === null) {
              throw new Error('Task line changed or could not be found');
            }
            next = updated;
          }
          return next;
        });
      }
      await this.store.rebuild();
      return true;
    } catch (error) {
      console.error('Task Loom: batch scheduling failed', error);
      new Notice(
        t(
          '安排任务失败：任务所在行已变化，请刷新后重试。',
          'Could not schedule the tasks. Refresh and try again.',
        ),
      );
      void this.store.rebuild();
      return false;
    }
  }

  async moveTaskToBucket(task: TaskNode, bucket: BoardBucket): Promise<void> {
    if (bucket === 'done') {
      if (!task.checked) {
        await this.updateTaskLine(
          task,
          (line) => toggleCheckboxInLine(line, true),
          t('更新完成状态失败', 'Could not update completion'),
        );
      }
      return;
    }
    if (bucket === 'overdue') return;

    const targetDate = bucketDropDate(bucket, todayIso(), this.settings.thisWeekMode);
    if (targetDate === undefined) return;
    await this.updateTaskLine(
      task,
      (line) => {
        const dated = setDueDateInLine(line, targetDate);
        if (dated === null) return null;
        return toggleCheckboxInLine(dated, false);
      },
      t('移动任务失败', 'Could not move task'),
    );
  }

  async openTask(
    task: TaskNode,
    event?: MouseEvent,
    forceMode?: OpenFileMode,
  ): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(task.filePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return;
    }
    await this.openFileInWorkspace(
      file,
      task.line,
      event,
      forceMode,
      t('打开笔记失败。', 'Could not open the note.'),
    );
  }

  async openProject(
    project: ProjectInfo,
    event?: MouseEvent,
    forceMode?: OpenFileMode,
  ): Promise<void> {
    if (!project.homeNotePath) {
      new Notice(t('这个项目没有同名主页或 index.md。', 'This project has no same-named note or index.md.'));
      return;
    }
    const file = this.app.vault.getAbstractFileByPath(project.homeNotePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到项目主页。', 'Project note not found.'));
      return;
    }
    await this.openFileInWorkspace(
      file,
      undefined,
      event,
      forceMode,
      t('打开项目主页失败。', 'Could not open the project note.'),
    );
  }

  private async openFileInWorkspace(
    file: TFile,
    line: number | undefined,
    event: MouseEvent | undefined,
    forceMode: OpenFileMode | undefined,
    failureMessage: string,
  ): Promise<void> {
    try {
      const mode = forceMode ?? this.settings.openMode;
      if (shouldOpenInDrawer(mode, event)) {
        const drawerLeaf = this.resolveDrawerLeaf();
        if (drawerLeaf) {
          await drawerLeaf.openFile(file, {
            active: true,
            state: { mode: 'preview' },
            eState: line !== undefined ? { line, scroll: line } : undefined,
          });
          await this.app.workspace.revealLeaf(drawerLeaf);
          return;
        }
      }
      const leaf = this.app.workspace.getLeaf('tab');
      await leaf.openFile(file, { active: true });
      if (line !== undefined) leaf.setEphemeralState({ line, scroll: line });
    } catch (error) {
      console.error('Task Loom: open note failed', error);
      new Notice(failureMessage);
    }
  }

  private resolveDrawerLeaf(): WorkspaceLeaf | null {
    if (this.drawerLeaf && this.isInRightSidebar(this.drawerLeaf)) {
      return this.drawerLeaf;
    }
    this.drawerLeaf = null;
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      if (!this.isInRightSidebar(leaf)) continue;
      const filePath = leaf.getViewState().state?.file;
      if (typeof filePath === 'string' && this.isInsideProjectsFolder(filePath)) {
        this.drawerLeaf = leaf;
        return leaf;
      }
    }
    const leaf = this.app.workspace.getRightLeaf(false);
    if (leaf) this.drawerLeaf = leaf;
    return leaf;
  }

  private isInRightSidebar(leaf: WorkspaceLeaf): boolean {
    const right = this.app.workspace.rightSplit;
    if (!right) return false;
    let item: WorkspaceItem | null = leaf;
    while (item) {
      if (item === right) return true;
      item = item.parent;
    }
    return false;
  }

  private isInsideProjectsFolder(filePath: string): boolean {
    const folder = this.settings.projectsFolder.replace(/^\/+|\/+$/g, '');
    return folder.length > 0 && filePath.startsWith(`${folder}/`);
  }

  async updateSettings(patch: Partial<TaskLoomSettings>): Promise<void> {
    const next = { ...this.settings, ...patch };
    next.projectsFolder = next.projectsFolder.trim() || DEFAULT_PROJECTS_FOLDER;
    next.scanMode = next.scanMode === 'all-notes' ? 'all-notes' : 'project-home';
    next.excludedFolders = next.excludedFolders
      .map((folder) => folder.trim())
      .filter((folder) => folder.length > 0);
    next.thisWeekMode = normalizeThisWeekMode(next.thisWeekMode);
    next.boardLabels = normalizeBoardLabels(next.boardLabels);
    next.openMode = normalizeOpenFileMode(next.openMode);
    this.settings = next;
    await this.saveData(this.settings);
    await this.store.rebuild();
  }

  async resetSettings(): Promise<void> {
    this.settings = cloneDefaults();
    await this.saveData(this.settings);
    await this.store.rebuild();
  }

  private async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as Partial<TaskLoomSettings> | null;
    const excluded = Array.isArray(saved?.excludedFolders)
      ? saved.excludedFolders.filter((item): item is string => typeof item === 'string')
      : [...DEFAULT_SETTINGS.excludedFolders];
    this.settings = {
      projectsFolder: typeof saved?.projectsFolder === 'string' && saved.projectsFolder.trim()
        ? saved.projectsFolder
        : DEFAULT_PROJECTS_FOLDER,
      scanMode: saved?.scanMode === 'all-notes' ? 'all-notes' : 'project-home',
      excludedFolders: excluded,
      thisWeekMode: normalizeThisWeekMode(saved?.thisWeekMode),
      boardLabels: normalizeBoardLabels(saved?.boardLabels),
      openMode: normalizeOpenFileMode(saved?.openMode),
    };
  }

  private refreshViews(): void {
    for (const view of this.views) view.requestRender();
  }

  private async updateTaskLine(
    task: TaskNode,
    updater: (line: string) => string | null,
    failureLabel: string,
  ): Promise<boolean> {
    const file = this.app.vault.getAbstractFileByPath(task.filePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return false;
    }
    try {
      let changed = false;
      await this.app.vault.process(file, (content) => {
        const next = rewriteLine(content, task.line, task.rawLine, updater);
        if (next === null) {
          throw new Error('Task line changed or could not be found');
        }
        changed = next !== content;
        return next;
      });
      if (changed) await this.store.rebuild();
      return true;
    } catch (error) {
      console.error('Task Loom: task writeback failed', error);
      new Notice(
        `${failureLabel}：${t('任务所在行已变化，请刷新后重试。', 'The task line changed. Refresh and try again.')}`,
      );
      void this.store.rebuild();
      return false;
    }
  }
}
