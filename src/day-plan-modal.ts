import { App, Modal, Notice } from 'obsidian';
import {
  addDays,
  diffDays,
  formatLongDate,
  isValidIsoDate,
  todayIso,
  weekdayIndex,
} from './dates.ts';
import {
  durationBetweenDateTimes,
  endDateTimeFor,
} from './day-plan.ts';
import { isChinese, t } from './i18n.ts';
import {
  defaultStartForDate,
  endTimeFor,
  normalizeEndTimeText,
  normalizeTimeText,
  timeToMinutes,
  toTimeInputValue,
} from './time.ts';

export interface DayPlanTimePayload {
  title: string;
  startDate: string;
  endDate: string;
  start: string | null;
  end: string | null;
}

export interface DayPlanTaskModalOptions {
  mode: 'create' | 'edit';
  initialStartDate: string;
  initialEndDate: string;
  initialStart: string;
  initialEnd: string;
  defaultMinutes: number;
  taskTitle?: string;
  initialTitle?: string;
  onSubmit: (payload: DayPlanTimePayload) => Promise<boolean>;
  onClearTime?: () => Promise<boolean>;
  onClearDates?: () => Promise<boolean>;
  onDelete?: () => void;
}

function durationLabel(minutes: number): string {
  const value = Math.max(1, Math.round(minutes));
  const days = Math.floor(value / (24 * 60));
  const rest = value - days * (24 * 60);
  const hours = Math.floor(rest / 60);
  const mins = rest % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(t(`${days} 天`, `${days} day${days === 1 ? '' : 's'}`));
  if (hours > 0) parts.push(t(`${hours} 小时`, `${hours} h`));
  if (mins > 0 || parts.length === 0) parts.push(t(`${mins} 分钟`, `${mins} min`));
  return parts.join(' ');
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
    const { mode } = this.options;

    contentEl.createEl('h2', {
      text: mode === 'create'
        ? t('新建任务', 'New task')
        : t('调整任务时间', 'Adjust task time'),
    });
    const meta = contentEl.createDiv({ cls: 'pl-time-meta' });
    const dateMeta = meta.createDiv({ cls: 'pl-time-date' });
    if (mode === 'edit' && this.options.taskTitle) {
      meta.createDiv({
        cls: 'pl-time-task',
        text: this.options.taskTitle,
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

    const dateRow = contentEl.createDiv({ cls: 'pl-time-row pl-time-date-row' });
    const startDateField = dateRow.createDiv({ cls: 'pl-date-field' });
    startDateField.createEl('label', {
      text: t('开始日期', 'Start date'),
      attr: { for: 'task-loom-time-start-date' },
    });
    const startDateInput = startDateField.createEl('input', {
      cls: 'pl-date-input',
      attr: {
        id: 'task-loom-time-start-date',
        type: 'date',
      },
    });
    startDateInput.value = this.options.initialStartDate;

    const endDateField = dateRow.createDiv({ cls: 'pl-date-field' });
    endDateField.createEl('label', {
      text: t('结束日期', 'End date'),
      attr: { for: 'task-loom-time-end-date' },
    });
    const endDateInput = endDateField.createEl('input', {
      cls: 'pl-date-input',
      attr: {
        id: 'task-loom-time-end-date',
        type: 'date',
      },
    });
    endDateInput.value = this.options.initialEndDate;

    const today = todayIso();
    const nextMonday = addDays(today, 7 - weekdayIndex(today));
    const dateQuick = contentEl.createDiv({ cls: 'pl-time-dates-quick' });
    const addDateQuick = (label: string, target: string): void => {
      const button = dateQuick.createEl('button', {
        cls: 'pl-quick-btn pl-time-date-quick',
        text: label,
        attr: { type: 'button' },
      });
      button.addEventListener('click', () => {
        const span = Math.max(0, diffDays(startDateInput.value, endDateInput.value));
        startDateInput.value = target;
        endDateInput.value = addDays(target, span);
        syncMeta();
        syncHint();
      });
    };
    addDateQuick(t('今天', 'Today'), today);
    addDateQuick(t('明天', 'Tomorrow'), addDays(today, 1));
    addDateQuick(t('下周一', 'Next Monday'), nextMonday);
    const sameDayButton = dateQuick.createEl('button', {
      cls: 'pl-quick-btn pl-time-date-quick',
      text: t('仅当天', 'Same day'),
      attr: { type: 'button' },
    });
    sameDayButton.addEventListener('click', () => {
      endDateInput.value = startDateInput.value;
      syncMeta();
      syncHint();
    });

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
    startInput.value = this.options.initialStart
      ? toTimeInputValue(this.options.initialStart)
      : '';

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
    endInput.value = this.options.initialEnd
      ? toTimeInputValue(this.options.initialEnd)
      : '';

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
        let start = normalizeTimeText(startInput.value);
        if (!start) {
          const startDate = isValidIsoDate(startDateInput.value)
            ? startDateInput.value
            : this.options.initialStartDate;
          start = defaultStartForDate(startDate, today, new Date());
          startInput.value = toTimeInputValue(start);
        }
        const startDate = isValidIsoDate(startDateInput.value)
          ? startDateInput.value
          : this.options.initialStartDate;
        const end = endDateTimeFor(startDate, start, duration.minutes);
        if (end) {
          endDateInput.value = end.endDate;
          endInput.value = toTimeInputValue(end.endTime);
        }
        syncMeta();
        syncHint();
      });
    }

    const hint = contentEl.createDiv({ cls: 'pl-time-hint' });
    let lastStart = startInput.value;
    const syncMeta = (): void => {
      const startDate = isValidIsoDate(startDateInput.value)
        ? startDateInput.value
        : this.options.initialStartDate;
      if (mode === 'create') {
        dateMeta.textContent = t(
          `写入 ${startDate} 日报`,
          `Write to the ${startDate} daily note`,
        );
      } else {
        dateMeta.textContent = formatLongDate(startDate, isChinese());
      }
    };

    const readTimeDraft = (): {
      start: string | null;
      end: string | null;
      error: string | null;
      autoEnd: string | null;
    } => {
      const rawStart = startInput.value.trim();
      const rawEnd = endInput.value.trim();
      if (!rawStart && !rawEnd) {
        if (mode === 'create') {
          return {
            start: null,
            end: null,
            autoEnd: null,
            error: t('请填写开始和结束时间。', 'Enter a start and end time.'),
          };
        }
        return { start: null, end: null, autoEnd: null, error: null };
      }
      if (!rawStart) {
        return {
          start: null,
          end: null,
          autoEnd: null,
          error: t('填写结束时间前，请先填写开始时间。', 'Enter a start time before the end time.'),
        };
      }
      const start = normalizeTimeText(rawStart);
      if (!start) {
        return {
          start: null,
          end: null,
          autoEnd: null,
          error: t('请选择有效的开始时间。', 'Pick a valid start time.'),
        };
      }
      if (!rawEnd) {
        const autoEnd = endTimeFor(start, this.options.defaultMinutes);
        return { start, end: autoEnd, autoEnd, error: null };
      }
      const end = normalizeEndTimeText(rawEnd);
      if (!end) {
        return {
          start: null,
          end: null,
          autoEnd: null,
          error: t('请选择有效的结束时间。', 'Pick a valid end time.'),
        };
      }
      const startDate = startDateInput.value;
      const endDate = endDateInput.value;
      if (
        isValidIsoDate(startDate)
        && isValidIsoDate(endDate)
        && startDate === endDate
      ) {
        const startMinutes = timeToMinutes(start);
        const endMinutes = timeToMinutes(end);
        if (
          startMinutes === null
          || endMinutes === null
          || endMinutes <= startMinutes
        ) {
          return {
            start: null,
            end: null,
            autoEnd: null,
            error: t('同一天的结束时间需要晚于开始时间。', 'On the same day, the end time must be after the start time.'),
          };
        }
      }
      return { start, end, autoEnd: null, error: null };
    };

    const syncHint = (): void => {
      const startDate = startDateInput.value;
      const endDate = endDateInput.value;
      if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
        hint.textContent = t('请选择有效的起止日期。', 'Pick valid start and end dates.');
        hint.addClass('is-invalid');
        return;
      }
      if (startDate > endDate) {
        hint.textContent = t(
          '结束日期不能早于开始日期。',
          'The end date cannot be earlier than the start date.',
        );
        hint.addClass('is-invalid');
        return;
      }
      const time = readTimeDraft();
      if (time.error) {
        hint.textContent = time.error;
        hint.addClass('is-invalid');
        return;
      }
      const marker = startDate < endDate
        ? `⏳ ${startDate} 📅 ${endDate}`
        : `📅 ${endDate}`;
      if (!time.start || !time.end) {
        hint.textContent = t(
          `未设置时间段 · 仅保留日期 ${marker}`,
          `No time range · keeps dates only ${marker}`,
        );
        hint.removeClass('is-invalid');
        return;
      }
      const duration = durationBetweenDateTimes(
        startDate,
        time.start,
        endDate,
        time.end,
      );
      if (duration === null) {
        hint.textContent = t(
          '时间段无效，请检查开始与结束时间。',
          'Invalid time range; check the start and end times.',
        );
        hint.addClass('is-invalid');
        return;
      }
      const days = diffDays(startDate, endDate) + 1;
      const dayPart = days > 1 ? t(`跨 ${days} 天 · `, `${days} days · `) : '';
      hint.textContent = t(
        `${dayPart}${time.start}–${time.end}（${durationLabel(duration)}）· ${marker}`,
        `${dayPart}${time.start}–${time.end} (${durationLabel(duration)}) · ${marker}`,
      );
      hint.removeClass('is-invalid');
    };

    startInput.addEventListener('change', () => {
      const newStart = normalizeTimeText(startInput.value);
      const prevStart = normalizeTimeText(lastStart);
      const prevEnd = normalizeEndTimeText(endInput.value);
      if (newStart && prevStart && prevEnd) {
        const startDate = startDateInput.value;
        const endDate = endDateInput.value;
        if (isValidIsoDate(startDate) && startDate === endDate) {
          const duration = durationBetweenDateTimes(startDate, prevStart, endDate, prevEnd);
          if (duration !== null) {
            endInput.value = toTimeInputValue(endTimeFor(newStart, duration));
          }
        }
      }
      lastStart = startInput.value;
      syncMeta();
      syncHint();
    });
    startDateInput.addEventListener('input', () => {
      syncMeta();
      syncHint();
    });
    endDateInput.addEventListener('input', () => {
      syncMeta();
      syncHint();
    });
    startInput.addEventListener('input', syncHint);
    endInput.addEventListener('input', syncHint);
    syncMeta();
    syncHint();

    const hasExistingTime = Boolean(this.options.initialStart || this.options.initialEnd);
    if (mode === 'edit' && (this.options.onClearTime || this.options.onClearDates || this.options.onDelete)) {
      const secondary = contentEl.createDiv({ cls: 'pl-time-secondary' });
      if (this.options.onClearTime && hasExistingTime) {
        const clearTime = secondary.createEl('button', {
          cls: 'pl-btn pl-btn-ghost pl-time-clear',
          text: t('清除时间', 'Clear time'),
          attr: { type: 'button' },
        });
        clearTime.addEventListener('click', () => {
          void this.runAction(clearTime, this.options.onClearTime);
        });
      }
      if (this.options.onClearDates) {
        const clearDates = secondary.createEl('button', {
          cls: 'pl-btn pl-btn-ghost pl-time-clear',
          text: t('清除日期', 'Clear dates'),
          attr: { type: 'button' },
        });
        clearDates.addEventListener('click', () => {
          void this.runAction(clearDates, this.options.onClearDates);
        });
      }
      if (this.options.onDelete) {
        const deleteButton = secondary.createEl('button', {
          cls: 'pl-btn pl-btn-danger pl-time-delete',
          text: t('删除任务…', 'Delete task…'),
          attr: { type: 'button' },
        });
        deleteButton.addEventListener('click', () => {
          this.close();
          this.options.onDelete?.();
        });
      }
    }

    const actions = contentEl.createDiv({ cls: 'pl-modal-actions' });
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
      void this.submit(
        titleInput,
        startDateInput,
        endDateInput,
        startInput,
        endInput,
        saveButton,
        syncHint,
      );
    });

    const onEnter = (event: KeyboardEvent): void => {
      if (event.key === 'Enter') {
        event.preventDefault();
        saveButton.click();
      }
    };
    if (titleInput) titleInput.addEventListener('keydown', onEnter);
    startDateInput.addEventListener('keydown', onEnter);
    endDateInput.addEventListener('keydown', onEnter);
    startInput.addEventListener('keydown', onEnter);
    endInput.addEventListener('keydown', onEnter);

    const touchDevice = typeof window.matchMedia === 'function'
      && window.matchMedia('(hover: none), (pointer: coarse)').matches;
    if (!touchDevice) {
      window.setTimeout(() => {
        const focusTarget = titleInput ?? startDateInput;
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

  private async runAction(
    button: HTMLButtonElement,
    action: (() => Promise<boolean>) | undefined,
  ): Promise<void> {
    if (!action || this.submitting) return;
    this.submitting = true;
    button.disabled = true;
    try {
      const ok = await action();
      if (ok) {
        this.close();
        return;
      }
    } catch (error) {
      console.error('Task Loom: day plan action failed', error);
      new Notice(t('操作失败，请重试。', 'Action failed. Try again.'));
    }
    this.submitting = false;
    button.disabled = false;
  }

  private async submit(
    titleInput: HTMLInputElement | null,
    startDateInput: HTMLInputElement,
    endDateInput: HTMLInputElement,
    startInput: HTMLInputElement,
    endInput: HTMLInputElement,
    saveButton: HTMLButtonElement,
    syncHint: () => void,
  ): Promise<void> {
    if (this.submitting) return;
    const title = (titleInput?.value ?? this.options.taskTitle ?? '').trim();
    if (this.options.mode === 'create' && !title) {
      new Notice(t('请输入任务名称。', 'Enter a task title.'));
      titleInput?.focus();
      return;
    }
    const startDate = startDateInput.value;
    const endDate = endDateInput.value;
    if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
      new Notice(t('请选择有效的起止日期。', 'Pick valid start and end dates.'));
      syncHint();
      return;
    }
    if (startDate > endDate) {
      new Notice(t('结束日期不能早于开始日期。', 'The end date cannot be earlier than the start date.'));
      endDateInput.focus();
      syncHint();
      return;
    }
    const rawStart = startInput.value.trim();
    const rawEnd = endInput.value.trim();
    let start: string | null = null;
    let end: string | null = null;
    if (rawStart || rawEnd) {
      if (!rawStart) {
        new Notice(t('填写结束时间前，请先填写开始时间。', 'Enter a start time before the end time.'));
        startInput.focus();
        syncHint();
        return;
      }
      start = normalizeTimeText(rawStart);
      if (!start) {
        new Notice(t('请选择有效的开始时间。', 'Pick a valid start time.'));
        startInput.focus();
        syncHint();
        return;
      }
      if (rawEnd) {
        end = normalizeEndTimeText(rawEnd);
      } else {
        end = endTimeFor(start, this.options.defaultMinutes);
      }
      if (!end) {
        new Notice(t('请选择有效的结束时间。', 'Pick a valid end time.'));
        endInput.focus();
        syncHint();
        return;
      }
      if (startDate === endDate) {
        const startMinutes = timeToMinutes(start);
        const endMinutes = timeToMinutes(end);
        if (
          startMinutes === null
          || endMinutes === null
          || endMinutes <= startMinutes
        ) {
          new Notice(t('同一天的结束时间需要晚于开始时间。', 'On the same day, the end time must be after the start time.'));
          endInput.focus();
          syncHint();
          return;
        }
      }
    } else if (this.options.mode === 'create') {
      new Notice(t('请填写开始和结束时间。', 'Enter a start and end time.'));
      startInput.focus();
      syncHint();
      return;
    }
    this.submitting = true;
    saveButton.disabled = true;
    try {
      const ok = await this.options.onSubmit({
        title,
        startDate,
        endDate,
        start,
        end,
      });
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
}
