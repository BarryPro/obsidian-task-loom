import { App, Modal, Notice } from 'obsidian';
import {
  diffDays,
  formatRangeLabel,
  isValidIsoDate,
} from './dates.ts';
import { isChinese, t } from './i18n.ts';
import { projectDisplayName } from './types.ts';
import type { ProjectInfo } from './types.ts';

export interface CalendarCreatePayload {
  project: ProjectInfo;
  title: string;
  start: string;
  end: string;
}

export interface CalendarCreateOptions {
  start: string;
  end: string;
  projects: ProjectInfo[];
  defaultProject: ProjectInfo | null;
  onSubmit: (payload: CalendarCreatePayload) => Promise<boolean>;
}

export class CalendarCreateModal extends Modal {
  private submitting = false;

  constructor(app: App, private readonly options: CalendarCreateOptions) {
    super(app);
  }

  onOpen(): void {
    const { contentEl, modalEl } = this;
    contentEl.empty();
    contentEl.addClass('pl-capture-modal', 'pl-create-modal');
    modalEl.addClass('pl-capture-modal-shell', 'pl-create-modal-shell');

    const initialStart = isValidIsoDate(this.options.start) ? this.options.start : this.options.end;
    const initialEnd = isValidIsoDate(this.options.end) ? this.options.end : initialStart;

    contentEl.createEl('h2', {
      text: initialStart === initialEnd
        ? t('新建任务', 'New task')
        : t('新建跨天任务', 'New multi-day task'),
    });

    const summary = contentEl.createDiv({ cls: 'pl-create-range' });
    const summaryText = summary.createDiv({ cls: 'pl-create-range-text' });
    const summaryMeta = summary.createDiv({ cls: 'pl-create-range-meta' });
    const syncSummary = (): void => {
      summaryText.textContent = initialStart <= initialEnd
        ? formatRangeLabel(startInput.value, endInput.value, isChinese())
        : formatRangeLabel(endInput.value, startInput.value, isChinese());
      const days = Math.abs(diffDays(startInput.value, endInput.value)) + 1;
      summaryMeta.textContent = t(`${days} 天`, `${days} day${days === 1 ? '' : 's'}`);
    };

    const titleField = contentEl.createDiv({ cls: 'pl-capture-field' });
    titleField.createEl('label', {
      text: t('任务名称', 'Task title'),
      attr: { for: 'task-loom-create-title' },
    });
    const titleInput = titleField.createEl('input', {
      cls: 'pl-capture-input',
      attr: {
        id: 'task-loom-create-title',
        type: 'text',
        placeholder: t('这几天要推进什么？', 'What do you want to move forward?'),
        autocomplete: 'off',
      },
    });

    const projectField = contentEl.createDiv({ cls: 'pl-capture-field' });
    projectField.createEl('label', {
      text: t('所属项目', 'Project'),
      attr: { for: 'task-loom-create-project' },
    });
    const projectSelect = projectField.createEl('select', {
      cls: 'pl-capture-select',
      attr: { id: 'task-loom-create-project' },
    });
    for (const project of this.options.projects) {
      const option = projectSelect.createEl('option', {
        text: projectDisplayName(project.name, isChinese()),
        attr: { value: project.name },
      });
      option.value = project.name;
    }
    if (this.options.defaultProject) {
      projectSelect.value = this.options.defaultProject.name;
    }

    const dateRow = contentEl.createDiv({ cls: 'pl-create-dates' });
    const startField = dateRow.createDiv({ cls: 'pl-capture-field' });
    startField.createEl('label', {
      text: t('开始日期', 'Start date'),
      attr: { for: 'task-loom-create-start' },
    });
    const startInput = startField.createEl('input', {
      cls: 'pl-capture-input',
      attr: { id: 'task-loom-create-start', type: 'date' },
    });
    startInput.value = initialStart;

    const endField = dateRow.createDiv({ cls: 'pl-capture-field' });
    endField.createEl('label', {
      text: t('结束日期', 'End date'),
      attr: { for: 'task-loom-create-end' },
    });
    const endInput = endField.createEl('input', {
      cls: 'pl-capture-input',
      attr: { id: 'task-loom-create-end', type: 'date' },
    });
    endInput.value = initialEnd;

    const hint = contentEl.createDiv({ cls: 'pl-capture-hint' });
    const syncHint = (): void => {
      const start = startInput.value;
      const end = endInput.value;
      if (!isValidIsoDate(start) || !isValidIsoDate(end)) {
        hint.textContent = t('请选择有效的起止日期。', 'Pick valid start and end dates.');
        hint.addClass('is-invalid');
        return;
      }
      if (start > end) {
        hint.textContent = t(
          '结束日期不能早于开始日期。',
          'The end date cannot be earlier than the start date.',
        );
        hint.addClass('is-invalid');
        return;
      }
      hint.removeClass('is-invalid');
      const project = this.options.projects.find((item) => item.name === projectSelect.value);
      const markers = start === end
        ? `📅 ${end}`
        : `⏳ ${start} · 📅 ${end}`;
      hint.textContent = t(
        `写入「${project?.name ?? '项目'}」主页，并在原行标记 ${markers}。`,
        `Adds a checkbox to the project home note with ${markers}.`,
      );
    };

    syncSummary();
    syncHint();
    summary.addEventListener('click', () => {
      startInput.focus();
    });
    startInput.addEventListener('input', () => {
      syncSummary();
      syncHint();
    });
    endInput.addEventListener('input', () => {
      syncSummary();
      syncHint();
    });
    projectSelect.addEventListener('change', syncHint);

    const actions = contentEl.createDiv({ cls: 'pl-modal-actions' });
    const cancelButton = actions.createEl('button', {
      cls: 'pl-btn',
      text: t('取消', 'Cancel'),
      attr: { type: 'button' },
    });
    cancelButton.addEventListener('click', () => this.close());

    const saveButton = actions.createEl('button', {
      cls: 'pl-btn mod-cta',
      text: t('创建任务', 'Create task'),
      attr: { type: 'button' },
    });
    saveButton.addEventListener('click', () => {
      void this.submit(
        titleInput,
        projectSelect,
        startInput,
        endInput,
        saveButton,
      );
    });

    titleInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        saveButton.click();
      }
    });
    for (const input of [startInput, endInput]) {
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          saveButton.click();
        }
      });
    }
    contentEl.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        saveButton.click();
      }
    });

    const touchDevice = typeof window.matchMedia === 'function'
      && window.matchMedia('(hover: none), (pointer: coarse)').matches;
    if (!touchDevice) window.setTimeout(() => titleInput.focus(), 0);
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private async submit(
    titleInput: HTMLInputElement,
    projectSelect: HTMLSelectElement,
    startInput: HTMLInputElement,
    endInput: HTMLInputElement,
    saveButton: HTMLButtonElement,
  ): Promise<void> {
    if (this.submitting) return;
    const title = titleInput.value.trim();
    const start = startInput.value;
    const end = endInput.value;
    if (!title) {
      new Notice(t('请输入任务名称。', 'Enter a task title.'));
      titleInput.focus();
      return;
    }
    if (!isValidIsoDate(start) || !isValidIsoDate(end)) {
      new Notice(t('请选择有效的起止日期。', 'Pick valid start and end dates.'));
      return;
    }
    if (start > end) {
      new Notice(t('结束日期不能早于开始日期。', 'The end date cannot be earlier than the start date.'));
      return;
    }
    const project = this.options.projects.find((item) => item.name === projectSelect.value);
    if (!project) {
      new Notice(t('请选择一个项目。', 'Choose a project.'));
      return;
    }
    this.submitting = true;
    saveButton.disabled = true;
    try {
      const ok = await this.options.onSubmit({ project, title, start, end });
      if (ok) {
        this.close();
        return;
      }
      this.submitting = false;
      saveButton.disabled = false;
    } catch (error) {
      console.error('Task Loom: calendar task creation failed', error);
      new Notice(t('创建任务失败，请重试。', 'Could not create the task. Try again.'));
      this.submitting = false;
      saveButton.disabled = false;
    }
  }
}
