import { App, Modal, Notice } from 'obsidian';
import {
  addDays,
  endOfWeek,
  formatShortDate,
  isValidIsoDate,
  startOfWeek,
  todayIso,
  weekdayIndex,
} from './dates.ts';
import { isChinese, t } from './i18n.ts';
import { projectDisplayName } from './types.ts';
import type { TaskNode } from './types.ts';

export interface DatePickerOptions {
  task: TaskNode;
  initialDate?: string;
  onPick: (date: string | null) => void | Promise<void>;
  onDelete?: () => void | Promise<void>;
}

export class DatePickerModal extends Modal {
  private inputEl: HTMLInputElement | null = null;

  constructor(app: App, private readonly options: DatePickerOptions) {
    super(app);
  }

  onOpen(): void {
    const { contentEl, modalEl } = this;
    contentEl.empty();
    contentEl.addClass('pl-date-modal');
    modalEl.addClass('pl-date-modal-shell');

    contentEl.createEl('h2', { text: t('安排需求日期', 'Schedule requirement') });
    contentEl.createDiv({
      cls: 'pl-date-task',
      text: this.options.task.displayText || t('（未命名需求）', '(Untitled requirement)'),
    });
    const metaParts = [projectDisplayName(this.options.task.project, isChinese())];
    if (this.options.task.section) metaParts.push(this.options.task.section);
    contentEl.createDiv({ cls: 'pl-date-project', text: metaParts.join(' · ') });

    const field = contentEl.createDiv({ cls: 'pl-date-field' });
    field.createEl('label', {
      text: t('计划日期', 'Planned date'),
      attr: { for: 'task-loom-date-input' },
    });
    const input = field.createEl('input', {
      cls: 'pl-date-input',
      attr: { id: 'task-loom-date-input', type: 'date' },
    });
    input.value = this.options.initialDate ?? this.options.task.due ?? todayIso();
    this.inputEl = input;
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void this.submit(input.value);
      }
    });

    const today = todayIso();
    const nextMonday = addDays(today, 7 - weekdayIndex(today));
    const quick = contentEl.createDiv({ cls: 'pl-date-quick' });
    this.addQuickButton(quick, t('今天', 'Today'), today);
    this.addQuickButton(quick, t('明天', 'Tomorrow'), addDays(today, 1));
    this.addQuickButton(quick, t('下周一', 'Next Monday'), nextMonday);
    this.addQuickButton(quick, t('本周末', 'This weekend'), endOfWeek(today));
    if (startOfWeek(today) !== today) {
      this.addQuickButton(quick, t('本周一', 'This Monday'), startOfWeek(today));
    }

    const actions = contentEl.createDiv({ cls: 'pl-modal-actions' });
    const { onDelete } = this.options;
    if (onDelete) {
      const deleteButton = actions.createEl('button', {
        cls: 'pl-btn pl-btn-danger',
        text: t('删除任务', 'Delete task'),
        attr: { type: 'button' },
      });
      deleteButton.addEventListener('click', () => {
        this.close();
        void onDelete();
      });
    }

    const clearButton = actions.createEl('button', {
      cls: 'pl-btn pl-btn-ghost',
      text: t('清除日期', 'Clear date'),
      attr: { type: 'button' },
    });
    clearButton.addEventListener('click', () => void this.submit(null));

    const cancelButton = actions.createEl('button', {
      cls: 'pl-btn',
      text: t('取消', 'Cancel'),
      attr: { type: 'button' },
    });
    cancelButton.addEventListener('click', () => this.close());

    const saveButton = actions.createEl('button', {
      cls: 'pl-btn mod-cta',
      text: t('保存日期', 'Save date'),
      attr: { type: 'button' },
    });
    saveButton.addEventListener('click', () => {
      void this.submit(input.value);
    });

    const touchDevice = typeof window.matchMedia === 'function'
      && window.matchMedia('(hover: none), (pointer: coarse)').matches;
    if (touchDevice) {
      window.setTimeout(() => {
        if (activeDocument.activeElement === input) input.blur();
      }, 60);
    } else {
      window.setTimeout(() => input.focus(), 0);
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private addQuickButton(parent: HTMLElement, label: string, iso: string): void {
    const button = parent.createEl('button', {
      cls: 'pl-quick-btn',
      attr: {
        type: 'button',
        title: formatShortDate(iso),
      },
    });
    button.createSpan({ text: label });
    button.createSpan({ cls: 'pl-quick-date', text: formatShortDate(iso) });
    button.addEventListener('click', () => void this.submit(iso));
  }

  private async submit(date: string | null): Promise<void> {
    if (date !== null && !isValidIsoDate(date)) {
      new Notice(t('请输入有效日期。', 'Enter a valid date.'));
      return;
    }
    try {
      await this.options.onPick(date);
      this.close();
    } catch (error) {
      console.error('Task Loom: date update failed', error);
      new Notice(t('日期更新失败，请重试。', 'Could not update the date. Try again.'));
    }
  }
}
