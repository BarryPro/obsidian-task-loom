import { App, Modal, Notice, setIcon } from 'obsidian';
import { formatLongDate, isValidIsoDate } from './dates.ts';
import { isChinese, t } from './i18n.ts';
import { projectDisplayName } from './types.ts';
import type { TaskNode } from './types.ts';

export interface TaskPickerOptions {
  date: string;
  tasks: TaskNode[];
  onConfirm: (tasks: TaskNode[]) => Promise<boolean> | boolean;
}

export class TaskPickerModal extends Modal {
  private readonly selected = new Set<string>();
  private query = '';
  private listEl: HTMLElement | null = null;
  private countEl: HTMLElement | null = null;
  private confirmButton: HTMLButtonElement | null = null;
  private submitting = false;

  constructor(app: App, private readonly options: TaskPickerOptions) {
    super(app);
  }

  onOpen(): void {
    const { contentEl, modalEl } = this;
    contentEl.empty();
    contentEl.addClass('pl-picker-modal');
    modalEl.addClass('pl-picker-modal-shell');

    const head = contentEl.createDiv({ cls: 'pl-picker-head' });
    const icon = head.createSpan({ cls: 'pl-picker-icon' });
    setIcon(icon, 'calendar-plus');
    const heading = head.createDiv({ cls: 'pl-picker-heading' });
    heading.createEl('h2', { text: t('安排任务到这一天', 'Schedule tasks for this day') });
    heading.createDiv({
      cls: 'pl-picker-date',
      text: formatLongDate(this.options.date, isChinese()),
    });

    const search = contentEl.createDiv({ cls: 'pl-picker-search' });
    const searchInput = search.createEl('input', {
      cls: 'pl-picker-search-input',
      attr: {
        type: 'search',
        placeholder: t('搜索需求或项目…', 'Search requirements or projects…'),
        'aria-label': t('搜索未排期需求', 'Search unscheduled requirements'),
      },
    });
    searchInput.addEventListener('input', () => {
      this.query = searchInput.value.trim().toLowerCase();
      this.renderList();
    });

    this.listEl = contentEl.createDiv({ cls: 'pl-picker-list' });
    this.renderList();

    const foot = contentEl.createDiv({ cls: 'pl-picker-foot' });
    this.countEl = foot.createSpan({ cls: 'pl-picker-count' });
    const actions = foot.createDiv({ cls: 'pl-picker-actions' });
    const cancelButton = actions.createEl('button', {
      cls: 'pl-picker-btn',
      text: t('取消', 'Cancel'),
      attr: { type: 'button' },
    });
    cancelButton.addEventListener('click', () => this.close());

    this.confirmButton = actions.createEl('button', {
      cls: 'pl-picker-btn mod-cta',
      text: t('安排任务', 'Schedule'),
      attr: { type: 'button' },
    });
    this.confirmButton.addEventListener('click', () => {
      void this.submit();
    });
    this.updateFooter();

    const touchDevice = typeof window.matchMedia === 'function'
      && window.matchMedia('(hover: none), (pointer: coarse)').matches;
    if (!touchDevice) window.setTimeout(() => searchInput.focus(), 0);
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private renderList(): void {
    const list = this.listEl;
    if (!list) return;
    list.empty();

    const groups = new Map<string, TaskNode[]>();
    for (const task of this.options.tasks) {
      if (!this.matchesQuery(task)) continue;
      const entries = groups.get(task.project) ?? [];
      entries.push(task);
      groups.set(task.project, entries);
    }

    if (groups.size === 0) {
      list.createDiv({
        cls: 'pl-picker-empty',
        text: t('没有匹配的未排期需求。', 'No unscheduled requirements match.'),
      });
      return;
    }

    for (const [project, tasks] of groups) {
      const group = list.createDiv({ cls: 'pl-picker-group' });
      const groupHead = group.createDiv({ cls: 'pl-picker-group-head' });
      groupHead.createSpan({
        cls: 'pl-picker-group-name',
        text: projectDisplayName(project, isChinese()),
      });
      groupHead.createSpan({ cls: 'pl-picker-group-count', text: String(tasks.length) });

      for (const task of tasks) {
        this.renderRow(group, task);
      }
    }
  }

  private matchesQuery(task: TaskNode): boolean {
    if (!this.query) return true;
    const haystack = `${task.displayText} ${task.project} ${task.section}`.toLowerCase();
    return haystack.includes(this.query);
  }

  private renderRow(parent: HTMLElement, task: TaskNode): void {
    const row = parent.createEl('label', { cls: 'pl-picker-row' });
    const checkbox = row.createEl('input', {
      cls: 'pl-picker-check',
      attr: { type: 'checkbox' },
    });
    checkbox.checked = this.selected.has(task.id);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) this.selected.add(task.id);
      else this.selected.delete(task.id);
      this.updateFooter();
    });

    const body = row.createDiv({ cls: 'pl-picker-row-body' });
    const titleText = task.displayText || t('（未命名需求）', '(Untitled requirement)');
    body.createSpan({ cls: 'pl-picker-row-title', text: titleText });
    if (task.section) {
      body.createSpan({ cls: 'pl-picker-row-meta', text: task.section });
    }
  }

  private updateFooter(): void {
    const count = this.selected.size;
    if (this.countEl) {
      this.countEl.textContent = t(`已选 ${count} 条`, `${count} selected`);
    }
    if (this.confirmButton) {
      this.confirmButton.disabled = count === 0 || this.submitting;
      this.confirmButton.textContent = this.submitting
        ? t('安排中…', 'Scheduling…')
        : count > 0
          ? t(`安排任务（${count}）`, `Schedule (${count})`)
          : t('安排任务', 'Schedule');
    }
  }

  private async submit(): Promise<void> {
    if (this.submitting) return;
    if (!isValidIsoDate(this.options.date)) {
      new Notice(t('目标日期无效，请重新选择日期。', 'The target date is invalid. Pick a date again.'));
      return;
    }
    const picked = this.options.tasks.filter((task) => this.selected.has(task.id));
    if (picked.length === 0) return;
    this.submitting = true;
    this.updateFooter();
    try {
      const ok = await this.options.onConfirm(picked);
      if (ok === false) {
        this.submitting = false;
        this.updateFooter();
        return;
      }
      this.close();
    } catch (error) {
      console.error('Task Loom: schedule tasks failed', error);
      new Notice(t('安排任务失败，请重试。', 'Could not schedule the tasks. Try again.'));
      this.submitting = false;
      this.updateFooter();
    }
  }
}
