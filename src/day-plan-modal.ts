import { App, Modal, Notice } from 'obsidian';
import { formatLongDate } from './dates.ts';
import { isChinese, t } from './i18n.ts';
import {
  endTimeFor,
  normalizeEndTimeText,
  normalizeTimeText,
  timeToMinutes,
  toTimeInputValue,
} from './time.ts';

export interface DayPlanTimePayload {
  title: string;
  start: string;
  end: string;
}

export interface DayPlanTaskModalOptions {
  date: string;
  mode: 'create' | 'edit';
  taskTitle?: string;
  initialTitle?: string;
  initialStart: string;
  initialEnd: string;
  defaultMinutes: number;
  onSubmit: (payload: DayPlanTimePayload) => Promise<boolean>;
  onClearTime?: () => Promise<boolean>;
}

export class DayPlanTaskModal extends Modal {
  private submitting = false;

  constructor(
    app: App,
    private readonly options: DayPlanTaskModalOptions,
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl, modalEl } = this;
    contentEl.empty();
    contentEl.addClass('pl-date-modal', 'pl-time-modal');
    modalEl.addClass('pl-date-modal-shell', 'pl-time-modal-shell');
    const { mode, date } = this.options;

    contentEl.createEl('h2', {
      text: mode === 'create'
        ? t('安排任务时间', 'Schedule task time')
        : t('调整任务时间', 'Adjust task time'),
    });
    const meta = contentEl.createDiv({ cls: 'pl-time-meta' });
    meta.createDiv({
      cls: 'pl-time-date',
      text: formatLongDate(date, isChinese()),
    });
    if (mode === 'edit' && this.options.taskTitle) {
      meta.createDiv({
        cls: 'pl-time-task',
        text: this.options.taskTitle,
      });
    } else {
      meta.createDiv({
        cls: 'pl-time-task',
        text: t(`写入 ${date} 日报`, `Write to the ${date} daily note`),
      });
    }

    let titleInput: HTMLInputElement | null = null;
    if (mode === 'create') {
      const titleField = contentEl.createDiv({ cls: 'pl-date-field' });
      titleField.createEl('label', {
        text: t('任务名称', 'Task title'),
        attr: { for: 'task-loom-time-title' },
      });
      titleInput = titleField.createEl('input', {
        cls: 'pl-date-input',
        attr: {
          id: 'task-loom-time-title',
          type: 'text',
          placeholder: t('这段时间做什么？', 'What are you working on?'),
          autocomplete: 'off',
        },
      });
      titleInput.value = this.options.initialTitle ?? '';
    }

    const timeRow = contentEl.createDiv({ cls: 'pl-time-row' });
    const startField = timeRow.createDiv({ cls: 'pl-date-field' });
    startField.createEl('label', {
      text: t('开始时间', 'Start time'),
      attr: { for: 'task-loom-time-start' },
    });
    const startInput = startField.createEl('input', {
      cls: 'pl-date-input',
      attr: {
        id: 'task-loom-time-start',
        type: 'time',
        step: '900',
      },
    });
    startInput.value = toTimeInputValue(this.options.initialStart);

    const endField = timeRow.createDiv({ cls: 'pl-date-field' });
    endField.createEl('label', {
      text: t('结束时间', 'End time'),
      attr: { for: 'task-loom-time-end' },
    });
    const endInput = endField.createEl('input', {
      cls: 'pl-date-input',
      attr: {
        id: 'task-loom-time-end',
        type: 'time',
        step: '900',
      },
    });
    endInput.value = toTimeInputValue(this.options.initialEnd);

    const durationRow = contentEl.createDiv({ cls: 'pl-time-durations' });
    const durations: { minutes: number; zh: string; en: string }[] = [
      { minutes: 30, zh: '30 分钟', en: '30 min' },
      { minutes: 60, zh: '1 小时', en: '1 hour' },
      { minutes: 90, zh: '1.5 小时', en: '1.5 hours' },
      { minutes: 120, zh: '2 小时', en: '2 hours' },
    ];
    for (const duration of durations) {
      const chip = durationRow.createEl('button', {
        cls: 'pl-quick-btn pl-time-duration',
        text: t(duration.zh, duration.en),
        attr: { type: 'button' },
      });
      chip.addEventListener('click', () => {
        const start = normalizeTimeText(startInput.value)
          ?? normalizeEndTimeText(startInput.value);
        if (!start || start === '24:00') return;
        endInput.value = toTimeInputValue(endTimeFor(start, duration.minutes));
      });
    }

    let lastStart = startInput.value;
    startInput.addEventListener('change', () => {
      const previousStart = timeToMinutes(lastStart);
      const previousEnd = timeToMinutes(endInput.value);
      const duration = previousStart !== null && previousEnd !== null && previousEnd > previousStart
        ? previousEnd - previousStart
        : this.options.defaultMinutes;
      const start = normalizeTimeText(startInput.value);
      if (start) endInput.value = toTimeInputValue(endTimeFor(start, duration));
      lastStart = startInput.value;
    });

    const hint = contentEl.createDiv({ cls: 'pl-time-hint' });
    const syncHint = (): void => {
      const start = normalizeTimeText(startInput.value);
      const end = normalizeEndTimeText(endInput.value);
      if (!start) {
        hint.textContent = t('请选择开始时间。', 'Pick a start time.');
        hint.addClass('is-invalid');
        return;
      }
      if (!end) {
        hint.textContent = t(
          `结束时间留空时按 ${this.options.defaultMinutes} 分钟计算。`,
          `An empty end time uses ${this.options.defaultMinutes} minutes.`,
        );
        hint.removeClass('is-invalid');
        return;
      }
      const startMinutes = timeToMinutes(start);
      const endMinutes = timeToMinutes(end);
      if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
        hint.textContent = t('结束时间需要晚于开始时间。', 'The end time must be after the start time.');
        hint.addClass('is-invalid');
        return;
      }
      const duration = endMinutes - startMinutes;
      hint.textContent = t(
        `${duration} 分钟 · 写入格式 ${start}–${end}`,
        `${duration} minutes · writes ${start}–${end}`,
      );
      hint.removeClass('is-invalid');
    };
    startInput.addEventListener('input', syncHint);
    endInput.addEventListener('input', syncHint);
    syncHint();

    const actions = contentEl.createDiv({ cls: 'pl-modal-actions' });
    if (mode === 'edit' && this.options.onClearTime) {
      const clearButton = actions.createEl('button', {
        cls: 'pl-btn pl-btn-ghost pl-time-clear',
        text: t('清除时间', 'Clear time'),
        attr: { type: 'button' },
      });
      clearButton.addEventListener('click', () => {
        void this.clear(clearButton);
      });
    }
    const cancelButton = actions.createEl('button', {
      cls: 'pl-btn',
      text: t('取消', 'Cancel'),
      attr: { type: 'button' },
    });
    cancelButton.addEventListener('click', () => this.close());
    const saveButton = actions.createEl('button', {
      cls: 'pl-btn mod-cta',
      text: mode === 'create' ? t('创建任务', 'Create task') : t('保存时间', 'Save time'),
      attr: { type: 'button' },
    });
    saveButton.addEventListener('click', () => {
      void this.submit(titleInput, startInput, endInput, saveButton);
    });

    const onEnter = (event: KeyboardEvent): void => {
      if (event.key === 'Enter') {
        event.preventDefault();
        saveButton.click();
      }
    };
    if (titleInput) titleInput.addEventListener('keydown', onEnter);
    startInput.addEventListener('keydown', onEnter);
    endInput.addEventListener('keydown', onEnter);

    const touchDevice = typeof window.matchMedia === 'function'
      && window.matchMedia('(hover: none), (pointer: coarse)').matches;
    if (!touchDevice) {
      window.setTimeout(() => {
        const focusTarget = titleInput ?? startInput;
        focusTarget.focus();
        if (focusTarget.type === 'text') {
          focusTarget.select();
        }
      }, 0);
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private async submit(
    titleInput: HTMLInputElement | null,
    startInput: HTMLInputElement,
    endInput: HTMLInputElement,
    saveButton: HTMLButtonElement,
  ): Promise<void> {
    if (this.submitting) return;
    const title = (titleInput?.value ?? this.options.taskTitle ?? '').trim();
    if (this.options.mode === 'create' && !title) {
      new Notice(t('请输入任务名称。', 'Enter a task title.'));
      titleInput?.focus();
      return;
    }
    const start = normalizeTimeText(startInput.value);
    if (!start) {
      new Notice(t('请选择有效的开始时间。', 'Pick a valid start time.'));
      startInput.focus();
      return;
    }
    const rawEnd = endInput.value.trim();
    const end = rawEnd
      ? normalizeEndTimeText(rawEnd)
      : endTimeFor(start, this.options.defaultMinutes);
    if (!end) {
      new Notice(t('请选择有效的结束时间。', 'Pick a valid end time.'));
      endInput.focus();
      return;
    }
    const startMinutes = timeToMinutes(start);
    const endMinutes = timeToMinutes(end);
    if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
      new Notice(t('结束时间需要晚于开始时间。', 'The end time must be after the start time.'));
      endInput.focus();
      return;
    }
    this.submitting = true;
    saveButton.disabled = true;
    try {
      const ok = await this.options.onSubmit({ title, start, end });
      if (ok) {
        this.close();
        return;
      }
    } catch (error) {
      console.error('Task Loom: day plan time update failed', error);
      new Notice(t('保存时间失败，请重试。', 'Could not save the time. Try again.'));
    }
    this.submitting = false;
    saveButton.disabled = false;
  }

  private async clear(clearButton: HTMLButtonElement): Promise<void> {
    if (this.submitting || !this.options.onClearTime) return;
    this.submitting = true;
    clearButton.disabled = true;
    try {
      const ok = await this.options.onClearTime();
      if (ok) {
        this.close();
        return;
      }
    } catch (error) {
      console.error('Task Loom: day plan clear time failed', error);
      new Notice(t('清除时间失败，请重试。', 'Could not clear the time. Try again.'));
    }
    this.submitting = false;
    clearButton.disabled = false;
  }
}
