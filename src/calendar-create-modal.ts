import { App, Modal, Notice, setIcon } from 'obsidian';
import {
  diffDays,
  formatRangeLabel,
  isValidIsoDate,
} from './dates.ts';
import { dailyNotePathFor } from './daily-config.ts';
import { isChinese, t } from './i18n.ts';
import { projectDisplayName } from './types.ts';
import type { ProjectInfo } from './types.ts';

export type CalendarCreateDestination =
  | { kind: 'daily' }
  | { kind: 'project'; project: ProjectInfo };

export interface CalendarCreatePayload {
  destination: CalendarCreateDestination;
  title: string;
  start: string;
  end: string;
}

export interface CalendarCreateOptions {
  start: string;
  end: string;
  initialTitle?: string;
  projects: ProjectInfo[];
  defaultProject: ProjectInfo | null;
  dailyFolder: string;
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

    const head = contentEl.createDiv({ cls: 'pl-create-head' });
    const headIcon = head.createDiv({ cls: 'pl-create-head-icon' });
    setIcon(headIcon, 'calendar-plus');
    const heading = head.createEl('h2', {
      text: initialStart === initialEnd
        ? t('新建任务', 'New task')
        : t('新建跨天任务', 'New multi-day task'),
    });

    const summary = contentEl.createDiv({ cls: 'pl-create-range' });
    const summaryIcon = summary.createDiv({ cls: 'pl-create-range-icon' });
    setIcon(summaryIcon, 'calendar-range');
    const summaryText = summary.createDiv({ cls: 'pl-create-range-text' });
    const summaryMeta = summary.createDiv({ cls: 'pl-create-range-meta' });
    const syncSummary = (): void => {
      summaryText.textContent = initialStart <= initialEnd
        ? formatRangeLabel(startInput.value, endInput.value, isChinese())
        : formatRangeLabel(endInput.value, startInput.value, isChinese());
      const days = Math.abs(diffDays(startInput.value, endInput.value)) + 1;
      summaryMeta.textContent = t(`${days} 天`, `${days} day${days === 1 ? '' : 's'}`);
      summary.toggleClass('is-multiday', days > 1);
      heading.textContent = days > 1
        ? t('新建跨天任务', 'New multi-day task')
        : t('新建任务', 'New task');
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
    titleInput.value = this.options.initialTitle ?? '';

    const destinationField = contentEl.createDiv({ cls: 'pl-capture-field' });
    destinationField.createEl('label', {
      text: t('任务归属', 'Destination'),
    });
    const destinationSwitch = destinationField.createDiv({
      cls: 'pl-create-dest-switch',
      attr: {
        role: 'group',
        'aria-label': t('任务归属', 'Destination'),
      },
    });
    const dailyButton = destinationSwitch.createEl('button', {
      cls: 'pl-create-dest-btn is-active',
      attr: {
        type: 'button',
        'aria-pressed': 'true',
        'data-destination': 'daily',
      },
    });
    dailyButton.createSpan({
      cls: 'pl-create-dest-title',
      text: t('日常计划', 'Daily plan'),
    });
    dailyButton.createSpan({
      cls: 'pl-create-dest-sub',
      text: t('不关联项目 · 写入日报', 'No project · daily note'),
    });
    const projectButton = destinationSwitch.createEl('button', {
      cls: 'pl-create-dest-btn',
      attr: {
        type: 'button',
        'aria-pressed': 'false',
        'data-destination': 'project',
      },
    });
    projectButton.createSpan({
      cls: 'pl-create-dest-title',
      text: t('关联项目', 'Link a project'),
    });
    projectButton.createSpan({
      cls: 'pl-create-dest-sub',
      text: t('写入项目主页', 'Write to project note'),
    });
    if (this.options.projects.length === 0) {
      projectButton.disabled = true;
      projectButton.setAttr('title', t(
        '当前没有可写入的项目主页',
        'No project home note is available',
      ));
    }

    const projectField = contentEl.createDiv({
      cls: 'pl-capture-field pl-create-project-field is-hidden',
    });
    projectField.createEl('label', {
      text: t('选择项目', 'Project'),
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
    let destinationKind: 'daily' | 'project' = 'daily';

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
        hint.removeAttribute('title');
        return;
      }
      if (start > end) {
        hint.textContent = t(
          '结束日期不能早于开始日期。',
          'The end date cannot be earlier than the start date.',
        );
        hint.addClass('is-invalid');
        hint.removeAttribute('title');
        return;
      }
      hint.removeClass('is-invalid');
      const markers = start === end
        ? `📅 ${end}`
        : `⏳ ${start} · 📅 ${end}`;
      if (destinationKind === 'daily') {
        hint.setAttribute('title', dailyNotePathFor(this.options.dailyFolder, start));
        hint.textContent = t(
          `不关联项目 · 写入 ${start} 日报的 #Todo 区，并标记 ${markers}。`,
          `No project · adds to the ${start} daily note with ${markers}.`,
        );
      } else {
        const project = this.options.projects.find((item) => item.name === projectSelect.value);
        hint.setAttribute('title', project?.homeNotePath ?? '');
        hint.textContent = t(
          `写入「${project?.name ?? '项目'}」主页，并标记 ${markers}。`,
          `Adds to the "${project?.name ?? 'project'}" home note with ${markers}.`,
        );
      }
    };

    const setDestination = (kind: 'daily' | 'project'): void => {
      destinationKind = kind === 'project' && this.options.projects.length > 0
        ? 'project'
        : 'daily';
      dailyButton.toggleClass('is-active', destinationKind === 'daily');
      projectButton.toggleClass('is-active', destinationKind === 'project');
      dailyButton.setAttr('aria-pressed', String(destinationKind === 'daily'));
      projectButton.setAttr('aria-pressed', String(destinationKind === 'project'));
      projectField.toggleClass('is-hidden', destinationKind !== 'project');
      syncHint();
    };
    dailyButton.addEventListener('click', () => setDestination('daily'));
    projectButton.addEventListener('click', () => setDestination('project'));

    syncSummary();
    setDestination('daily');
    summary.addEventListener('click', () => {
      startInput.focus();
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
    const syncSubmitLabel = (): void => {
      const isMultiDay = startInput.value !== endInput.value;
      saveButton.textContent = isMultiDay
        ? t('创建跨天任务', 'Create multi-day task')
        : t('创建任务', 'Create task');
    };
    const syncForm = (): void => {
      syncSummary();
      syncHint();
      syncSubmitLabel();
    };
    for (const input of [startInput, endInput]) {
      input.addEventListener('input', syncForm);
    }
    syncForm();
    saveButton.addEventListener('click', () => {
      void this.submit(
        titleInput,
        destinationKind,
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
    if (!touchDevice) {
      window.setTimeout(() => {
        titleInput.focus();
        if (titleInput.value) titleInput.select();
      }, 0);
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private async submit(
    titleInput: HTMLInputElement,
    destinationKind: 'daily' | 'project',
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
    let destination: CalendarCreateDestination = { kind: 'daily' };
    if (destinationKind === 'project') {
      const project = this.options.projects.find((item) => item.name === projectSelect.value);
      if (!project) {
        new Notice(t('请选择一个项目。', 'Choose a project.'));
        return;
      }
      destination = { kind: 'project', project };
    }
    this.submitting = true;
    saveButton.disabled = true;
    try {
      const ok = await this.options.onSubmit({ destination, title, start, end });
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
