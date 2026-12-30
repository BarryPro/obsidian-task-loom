import { App, TFile } from 'obsidian';
import {
  isExcludedPath,
  isPathInside,
  normalizeFolderPath,
  projectOfPath,
} from './paths.ts';
import { parseMarkdownTasks } from './parser.ts';
import type { ParsedNote, ProjectInfo, TaskLoomSettings, TaskNode } from './types.ts';

function projectPathFor(projectsRoot: string, project: string): string {
  return projectsRoot ? `${projectsRoot}/${project}` : project;
}

export class TaskStore {
  private notes = new Map<string, ParsedNote>();
  private projects: ProjectInfo[] = [];
  private loaded = false;
  private rebuildToken = 0;
  private rebuildTimer: number | null = null;
  private lastSignature = '';

  constructor(
    private readonly app: App,
    private readonly getSettings: () => TaskLoomSettings,
    private readonly onChange: () => void,
  ) {}

  get isLoaded(): boolean {
    return this.loaded;
  }

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    await this.rebuild();
  }

  async rebuild(): Promise<void> {
    const token = ++this.rebuildToken;
    const settings = this.getSettings();
    const root = normalizeFolderPath(settings.projectsFolder);
    const projectFiles = new Map<string, TFile[]>();
    const candidatePaths = new Set<string>();

    for (const file of this.app.vault.getMarkdownFiles()) {
      if (!isPathInside(file.path, root)) continue;
      if (isExcludedPath(file.path, settings.excludedFolders)) continue;
      const project = projectOfPath(file.path, root);
      if (!project) continue;
      candidatePaths.add(file.path);
      const files = projectFiles.get(project) ?? [];
      files.push(file);
      projectFiles.set(project, files);
    }

    const projects: ProjectInfo[] = [];
    const toParse: { file: TFile; project: string }[] = [];

    for (const [project, files] of projectFiles) {
      const projectPath = projectPathFor(root, project);
      const sameName = `${projectPath}/${project}.md`;
      const indexNote = `${projectPath}/index.md`;
      const homeNotePath = candidatePaths.has(sameName)
        ? sameName
        : candidatePaths.has(indexNote)
          ? indexNote
          : null;
      projects.push({ name: project, path: projectPath, homeNotePath });

      if (settings.scanMode === 'all-notes') {
        for (const file of files) toParse.push({ file, project });
      } else if (homeNotePath) {
        const homeFile = files.find((file) => file.path === homeNotePath);
        if (homeFile) toParse.push({ file: homeFile, project });
      }
    }

    const parsed = await Promise.all(
      toParse.map(async ({ file, project }) => {
        try {
          const content = await this.app.vault.read(file);
          return parseMarkdownTasks(
            content,
            file.path,
            project,
            projectPathFor(root, project),
          );
        } catch (error) {
          console.error(`Task Loom: failed to read ${file.path}`, error);
          return null;
        }
      }),
    );

    if (token !== this.rebuildToken) return;
    const nextNotes = new Map(
      parsed
        .filter((note): note is ParsedNote => note !== null)
        .map((note) => [note.path, note]),
    );
    const nextProjects = projects.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    const signature = JSON.stringify({
      projects: nextProjects,
      notes: [...nextNotes.values()],
    });
    if (this.loaded && signature === this.lastSignature) {
      return;
    }
    this.notes = nextNotes;
    this.projects = nextProjects;
    this.lastSignature = signature;
    this.loaded = true;
    this.onChange();
  }

  queueRebuild(): void {
    if (this.rebuildTimer !== null) return;
    this.rebuildTimer = window.setTimeout(() => {
      this.rebuildTimer = null;
      void this.rebuild();
    }, 80);
  }

  queueMetadataChange(file: TFile): void {
    if (file.extension !== 'md') return;
    if (this.notes.has(file.path) || this.isRelevantPath(file.path)) {
      this.queueRebuild();
    }
  }

  queuePathChange(filePath: string): void {
    if (this.notes.has(filePath) || this.isRelevantPath(filePath)) {
      this.queueRebuild();
    }
  }

  dispose(): void {
    if (this.rebuildTimer !== null) {
      window.clearTimeout(this.rebuildTimer);
      this.rebuildTimer = null;
    }
  }

  getProjects(): ProjectInfo[] {
    return this.projects;
  }

  getTasks(): TaskNode[] {
    const tasks: TaskNode[] = [];
    for (const note of this.notes.values()) tasks.push(...note.tasks);
    return tasks;
  }

  private isRelevantPath(filePath: string): boolean {
    const settings = this.getSettings();
    const root = normalizeFolderPath(settings.projectsFolder);
    return isPathInside(filePath, root);
  }
}
