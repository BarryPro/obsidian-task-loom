import { App, Modal } from 'obsidian';
import { t } from './i18n.ts';

export class DiscardChangesModal extends Modal {
  private discarded = false;

  constructor(
    app: App,
    private readonly onDiscard: () => void,
    private readonly onKeepEditing?: () => void,
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl, modalEl } = this;
    contentEl.empty();
    contentEl.addClass('pl-confirm-modal');
    modalEl.addClass('pl-confirm-modal-shell');

    contentEl.createEl('h2', {
      text: t('放弃未保存的修改？', 'Discard unsaved changes?'),
    });
    contentEl.createDiv({
      cls: 'pl-confirm-body',
      text: t(
        '这篇笔记还有未保存的修改，继续操作会丢失它们。',
        'This note has unsaved changes that will be lost.',
      ),
    });

    const actions = contentEl.createDiv({ cls: 'pl-modal-actions' });
    const keepButton = actions.createEl('button', {
      cls: 'pl-btn',
      text: t('继续编辑', 'Keep editing'),
      attr: { type: 'button' },
    });
    keepButton.addEventListener('click', () => this.close());

    const discardButton = actions.createEl('button', {
      cls: 'pl-btn mod-warning',
      text: t('放弃修改', 'Discard'),
      attr: { type: 'button' },
    });
    discardButton.addEventListener('click', () => {
      this.discarded = true;
      this.close();
      this.onDiscard();
    });
    keepButton.focus();
  }

  onClose(): void {
    this.contentEl.empty();
    if (!this.discarded) this.onKeepEditing?.();
  }
}
