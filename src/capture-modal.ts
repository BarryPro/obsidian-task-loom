import { App, Modal, Notice } from 'obsidian';
import { isChinese, t } from './i18n.ts';
import { projectDisplayName } from './types.ts';
import type { ProjectInfo } from './types.ts';

export type CaptureDestination = 'thino' | 'daily-todo' | 'project';

export interface CapturePayload {
  destination: CaptureDestination;
  text: string;
  asTask: boolean;
  project: ProjectInfo | null;
}

export interface QuickCaptureOptions {
  projects: ProjectInfo[];
  dailyFolder: string;
  today: string;
  onSubmit: (payload: CapturePayload) => Promise<boolean>;
}

export class QuickCaptureModal extends Modal {
  private destination: CaptureDestination = 'thino';
  private project: ProjectInfo | null = null;
  private readonly projects: ProjectInfo[];

  constructor(app: App, private readonly options: QuickCaptureOptions) {
    super(app);
    this.projects = options.projects.filter((project) => project.kind !== 'daily' && project.homeNotePath);
    if (this.projects.length === 0) this.destination = 'thino';
    this.project = this.projects[0] ?? null;
  }

  onOpen(): void {
    const { contentEl, modalEl } = this;
    contentEl.empty();
    contentEl.addClass('pl-capture-modal');
    modalEl.addClass('pl-capture-modal-shell');

    contentEl.createEl('h2', { text: t('快速收集', 'Quick capture') });

    const destField = contentEl.createDiv({ cls: 'pl-capture-field' });
    destField.createEl('label', {
      text: t('收集到', 'Capture to'),
      attr: { for: 'task-loom-capture-destination' },
    });
    const destSelect = destField.createEl('select', {
      cls: 'pl-capture-select',
      attr: { id: 'task-loom-capture-destination' },
    });
    this.addOption(destSelect, t('Thino 备忘录（今日日报）', 'Thino memo (today)'), 'thino');
    this.addOption(destSelect, t('日报 #Todo（今日日报）', 'Daily #Todo (today)'), 'daily-todo');
    if (this.projects.length > 0) {
      this.addOption(destSelect, t('项目需求', 'Project requirement'), 'project');
    }
    destSelect.value = this.destination;

    const projectField = contentEl.createDiv({ cls: 'pl-capture-field' });
    projectField.createEl('label', {
      text: t('项目', 'Project'),
      attr: { for: 'task-loom-capture-project' },
    });
    const projectSelect = projectField.createEl('select', {
      cls: 'pl-capture-select',
      attr: { id: 'task-loom-capture-project' },
    });
    for (const project of this.projects) {
      const option = projectSelect.createEl('option', {
        text: projectDisplayName(project.name, isChinese()),
        attr: { value: project.name },
      });
      option.value = project.name;
    }
    if (this.project) projectSelect.value = this.project.name;

    const textField = contentEl.createDiv({ cls: 'pl-capture-field' });
    textField.createEl('label', {
      text: t('内容', 'Content'),
      attr: { for: 'task-loom-capture-text' },
    });
    const textarea = textField.createEl('textarea', {
      cls: 'pl-capture-text',
      attr: {
        id: 'task-loom-capture-text',
        rows: '4',
        placeholder: t('写一条备忘或需求…', 'Write a memo or requirement…'),
      },
    });

    const taskRow = contentEl.createEl('label', { cls: 'pl-capture-task-row' });
    const taskCheckbox = taskRow.createEl('input', {
      attr: { type: 'checkbox' },
    });
    taskCheckbox.checked = true;
    taskRow.createSpan({
      text: t(
        '在 Thino 备忘录下生成可勾选任务（- [ ]）',
        'Create a checkbox task under the Thino memo (- [ ])',
      ),
    });

    const hint = contentEl.createDiv({ cls: 'pl-capture-hint' });

    const syncVisibility = (): void => {
      const isProject = this.destination === 'project';
      projectField.toggleClass('is-hidden', !isProject);
      taskRow.toggleClass('is-hidden', this.destination !== 'thino');
      if (isProject) {
        const selected = this.projects.find((item) => item.name === this.project?.name);
        hint.textContent = t(
          `写入 ${selected ? projectDisplayName(selected.name, isChinese()) : '项目'} 主页的任务区块`,
          `Adds a - [ ] requirement to the selected project note`,
        );
      } else if (this.destination === 'thino') {
        const notePath = this.options.dailyFolder
          ? `${this.options.dailyFolder}/${this.options.today}.md`
          : `${this.options.today}.md`;
        hint.textContent = t(
          `写入今日日报（${notePath}）末尾，Thino 会直接显示这条备忘录`,
          `Appends to today's daily note, where Thino will show it as a memo`,
        );
      } else {
        hint.textContent = t(
          `写入今日日报的 Logseq & #Todo 区域`,
          `Adds a - [ ] task under today's Logseq & #Todo section`,
        );
      }
    };

    destSelect.addEventListener('change', () => {
      this.destination = destSelect.value === 'project'
        ? 'project'
        : destSelect.value === 'daily-todo'
          ? 'daily-todo'
          : 'thino';
      syncVisibility();
    });
    projectSelect.addEventListener('change', () => {
      this.project = this.projects.find((item) => item.name === projectSelect.value) ?? null;
      syncVisibility();
    });
    syncVisibility();

    const actions = contentEl.createDiv({ cls: 'pl-modal-actions' });
    const cancelButton = actions.createEl('button', {
      cls: 'pl-btn',
      text: t('取消', 'Cancel'),
      attr: { type: 'button' },
    });
    cancelButton.addEventListener('click', () => this.close());

    const saveButton = actions.createEl('button', {
      cls: 'pl-btn mod-cta',
      text: t('收集', 'Capture'),
      attr: { type: 'button' },
    });
    const submit = async (): Promise<void> => {
      const text = textarea.value.trim();
      if (!text) {
        new Notice(t('请输入要收集的内容。', 'Enter something to capture.'));
        textarea.focus();
        return;
      }
      if (this.destination === 'project' && !this.project) {
        new Notice(t('请选择一个项目。', 'Choose a project.'));
        return;
      }
      saveButton.disabled = true;
      try {
        const ok = await this.options.onSubmit({
          destination: this.destination,
          text,
          asTask: taskCheckbox.checked,
          project: this.destination === 'project' ? this.project : null,
        });
        if (ok) this.close();
        else saveButton.disabled = false;
      } catch (error) {
        console.error('Task Loom: quick capture failed', error);
        new Notice(t('收集失败，请重试。', 'Capture failed. Try again.'));
        saveButton.disabled = false;
      }
    };
    saveButton.addEventListener('click', () => {
      void submit();
    });
    textarea.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        void submit();
      }
    });

    const touchDevice = typeof window.matchMedia === 'function'
      && window.matchMedia('(hover: none), (pointer: coarse)').matches;
    if (!touchDevice) window.setTimeout(() => textarea.focus(), 0);
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private addOption(select: HTMLSelectElement, label: string, value: CaptureDestination): void {
    const option = select.createEl('option', { text: label, attr: { value } });
    option.value = value;
  }
}
