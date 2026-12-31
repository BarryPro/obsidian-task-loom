import { App, Modal, setIcon } from 'obsidian';
import { isChinese, t } from './i18n.ts';
import { projectDisplayName } from './types.ts';
import type { TaskNode } from './types.ts';

export interface DeleteTaskOptions {
  task: TaskNode;
  descendantCount: number;
  onConfirm: () => Promise<boolean>;
}

export class DeleteTaskModal extends Modal {
  private busy = false;

  constructor(app: App, private readonly options: DeleteTaskOptions) {
    super(app);
  }

  onOpen(): void {
    const { contentEl, modalEl } = this;
    contentEl.empty();
    contentEl.addClass('pl-delete-modal');
    modalEl.addClass('pl-delete-modal-shell');

    const head = contentEl.createDiv({ cls: 'pl-delete-head' });
    const icon = head.createDiv({ cls: 'pl-delete-head-icon' });
    setIcon(icon, 'trash-2');
    head.createEl('h2', { text: t('删除任务？', 'Delete task?') });

    const { task } = this.options;
    const title = task.displayText || t('（未命名需求）', '(Untitled requirement)');
    contentEl.createDiv({
      cls: 'pl-delete-task',
      text: title,
      attr: { title },
    });

    const parts = [
      task.source === 'daily'
        ? t(`${task.noteTitle} 日报`, `${task.noteTitle} daily note`)
        : projectDisplayName(task.project, isChinese()),
    ];
    if (task.section) parts.push(task.section);
    contentEl.createDiv({
      cls: 'pl-delete-meta',
      text: parts.join(' · '),
    });

    const count = this.options.descendantCount;
    contentEl.createDiv({
      cls: 'pl-delete-warning',
      text: count > 0
        ? t(
          `将同时删除其下 ${count} 条 checklist，并从原笔记中移除对应行。`,
          `This also deletes ${count} nested checklist item${count === 1 ? '' : 's'} and removes the lines from the source note.`,
        )
        : t(
          '将从原笔记中移除这一行。',
          'This removes the task line from the source note.',
        ),
    });
    contentEl.createDiv({
      cls: 'pl-delete-hint',
      text: t(
        '删除后无法自动撤销，可在笔记历史版本中找回。',
        'Deletion cannot be undone automatically; recover it from the note history if needed.',
      ),
    });

    const actions = contentEl.createDiv({ cls: 'pl-delete-actions' });
    const cancel = actions.createEl('button', {
      cls: 'pl-btn',
      text: t('取消', 'Cancel'),
      attr: { type: 'button' },
    });
    cancel.addEventListener('click', () => this.close());

    const confirm = actions.createEl('button', {
      cls: 'pl-btn pl-btn-danger',
      text: t('删除任务', 'Delete task'),
      attr: { type: 'button' },
    });
    confirm.addEventListener('click', () => {
      if (this.busy) return;
      this.busy = true;
      confirm.disabled = true;
      cancel.disabled = true;
      void (async () => {
        try {
          const ok = await this.options.onConfirm();
          if (ok) this.close();
        } finally {
          this.busy = false;
          confirm.disabled = false;
          cancel.disabled = false;
        }
      })();
    });

    window.setTimeout(() => cancel.focus(), 0);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
