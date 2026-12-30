import { App, Component, MarkdownRenderer, Notice, Scope, TFile, setIcon } from 'obsidian';
import { DiscardChangesModal } from './confirm-modal.ts';
import { changeIndent } from './editor.ts';
import { t } from './i18n.ts';
import { centerScrollTop } from './scroll.ts';

const PREVIEW_TRIGGER_SELECTOR = [
  '.pl-row-title',
  '.pl-chip-title',
  '.pl-req-title',
  '.pl-child-title',
  '.pl-card-title',
  '.pl-tl-task-title',
  '.pl-project-link',
].join(', ');

export interface PreviewTarget {
  filePath: string;
  line?: number;
  highlightText?: string;
  edit?: boolean;
}

export interface PreviewDrawerOptions {
  onOpenInTab: (target: PreviewTarget) => void;
  onNoteSaved?: (filePath: string) => void;
}

export class PreviewDrawer {
  readonly layerEl: HTMLElement;
  private readonly panelEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly pathEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly editorEl: HTMLElement;
  private readonly textareaEl: HTMLTextAreaElement;
  private readonly editBarEl: HTMLElement;
  private readonly editStatusEl: HTMLElement;
  private readonly editEl: HTMLButtonElement;
  private readonly pinEl: HTMLButtonElement;
  private readonly openInTabEl: HTMLButtonElement;
  private readonly closeEl: HTMLButtonElement;
  private readonly cancelEl: HTMLButtonElement;
  private readonly saveEl: HTMLButtonElement;
  private readonly keyHandler: (event: KeyboardEvent) => void;
  private readonly captureKeyHandler: (event: KeyboardEvent) => void;
  private readonly outsideClickHandler: (event: MouseEvent) => void;
  private readonly outsideFocusHandler: (event: FocusEvent) => void;
  private readonly editScope = new Scope();
  private renderComponent: Component | null = null;
  private target: PreviewTarget | null = null;
  private renderToken = 0;
  private refreshTimer: number | null = null;
  private editing = false;
  private saving = false;
  private baseContent = '';
  private pinned = false;
  private discardPromptOpen = false;

  constructor(
    private readonly app: App,
    private readonly host: HTMLElement,
    private readonly component: Component,
    private readonly options: PreviewDrawerOptions,
  ) {
    this.layerEl = host.createDiv({
      cls: 'pl-drawer-layer',
      attr: { 'aria-hidden': 'true' },
    });
    this.panelEl = this.layerEl.createDiv({
      cls: 'pl-drawer-panel',
      attr: {
        role: 'dialog',
        'aria-label': t('笔记预览', 'Note preview'),
      },
    });
    const head = this.panelEl.createDiv({ cls: 'pl-drawer-head' });
    const heading = head.createDiv({ cls: 'pl-drawer-heading' });
    this.titleEl = heading.createDiv({ cls: 'pl-drawer-title' });
    this.pathEl = heading.createDiv({ cls: 'pl-drawer-path' });
    this.editEl = this.createHeadButton(
      head,
      'pencil',
      t('编辑笔记', 'Edit note'),
    );
    this.editEl.addClass('pl-drawer-edit-action');
    this.pinEl = this.createHeadButton(
      head,
      'pin',
      t('固定预览（失焦不关闭）', 'Pin preview (stay open when focus leaves)'),
    );
    this.pinEl.addClass('pl-drawer-pin-action');
    this.openInTabEl = this.createHeadButton(
      head,
      'external-link',
      t('在新标签页打开', 'Open in new tab'),
    );
    this.closeEl = this.createHeadButton(
      head,
      'x',
      t('关闭预览', 'Close preview'),
    );
    this.bodyEl = this.panelEl.createDiv({
      cls: 'pl-drawer-body markdown-rendered',
    });

    this.editorEl = this.panelEl.createDiv({ cls: 'pl-drawer-editor' });
    this.textareaEl = this.editorEl.createEl('textarea', {
      cls: 'pl-drawer-textarea',
      attr: {
        'aria-label': t('编辑笔记内容', 'Edit note content'),
        spellcheck: 'false',
        autocapitalize: 'off',
        autocomplete: 'off',
        autocorrect: 'off',
      },
    });
    this.editBarEl = this.editorEl.createDiv({ cls: 'pl-drawer-edit-bar' });
    this.editStatusEl = this.editBarEl.createSpan({ cls: 'pl-drawer-edit-status' });
    this.cancelEl = this.editBarEl.createEl('button', {
      cls: 'pl-drawer-edit-btn',
      text: t('取消', 'Cancel'),
      attr: { type: 'button' },
    });
    this.saveEl = this.editBarEl.createEl('button', {
      cls: 'pl-drawer-edit-btn is-primary',
      text: t('保存', 'Save'),
      attr: { type: 'button' },
    });

    this.editEl.addEventListener('click', () => {
      if (this.editing) {
        void this.save();
      } else {
        void this.enterEditMode();
      }
    });
    this.pinEl.addEventListener('click', () => {
      this.setPinned(!this.pinned);
    });
    this.cancelEl.addEventListener('click', () => this.requestExitEdit());
    this.saveEl.addEventListener('click', () => {
      void this.save();
    });
    this.textareaEl.addEventListener('input', () => this.updateEditState());
    this.textareaEl.addEventListener('keydown', (event) => {
      this.handleEditorKeydown(event);
    });
    this.closeEl.addEventListener('click', () => {
      this.guardUnsaved(() => this.close());
    });
    this.openInTabEl.addEventListener('click', () => {
      const target = this.target;
      if (!target) return;
      this.guardUnsaved(() => {
        this.options.onOpenInTab(target);
        this.close();
      });
    });
    this.bodyEl.addEventListener('click', (event) => this.handleBodyClick(event), true);
    this.outsideClickHandler = (event: MouseEvent) => {
      if (!this.isOpen || this.pinned) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (this.panelEl.contains(target)) return;
      if (host.ownerDocument.querySelector('.modal-container, .menu')) return;
      if (target.instanceOf(Element) && target.closest(PREVIEW_TRIGGER_SELECTOR)) return;
      if (this.editing && this.isDirty()) {
        event.preventDefault();
        event.stopPropagation();
        this.guardUnsaved(() => this.close());
        return;
      }
      this.guardUnsaved(() => this.close());
    };
    this.outsideFocusHandler = (event: FocusEvent) => {
      if (!this.isOpen || this.pinned) return;
      const target = event.target;
      if (!(target instanceof Node) || target === host.ownerDocument.body) return;
      if (this.panelEl.contains(target)) return;
      if (host.ownerDocument.querySelector('.modal-container, .menu')) return;
      if (target.instanceOf(Element) && target.closest(PREVIEW_TRIGGER_SELECTOR)) return;
      this.guardUnsaved(() => this.close());
    };
    this.keyHandler = (event: KeyboardEvent) => {
      if (!this.isOpen) return;
      if (host.ownerDocument.querySelector('.modal-container, .menu')) return;
      if (this.editing) {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          this.requestExitEdit();
        }
        return;
      }
      if (event.key !== 'Escape' || this.pinned) return;
      event.preventDefault();
      event.stopPropagation();
      this.close();
    };
    this.captureKeyHandler = (event: KeyboardEvent) => {
      if (!this.isOpen || !this.editing) return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return;
      if (host.ownerDocument.querySelector('.modal-container, .menu')) return;
      event.preventDefault();
      event.stopPropagation();
      void this.save();
    };
    this.editScope.register(['Mod'], 's', (event) => {
      if (!this.editing) return;
      event.preventDefault();
      void this.save();
      return false;
    });
    host.ownerDocument.addEventListener('keydown', this.keyHandler);
    host.ownerDocument.addEventListener('keydown', this.captureKeyHandler, true);
    host.ownerDocument.addEventListener('click', this.outsideClickHandler, true);
    host.ownerDocument.addEventListener('focusin', this.outsideFocusHandler, true);
    this.updateHeaderEditButton();
    this.updatePinButton();
  }

  get isOpen(): boolean {
    return this.target !== null && this.layerEl.hasClass('is-open');
  }

  get currentFilePath(): string | null {
    return this.target?.filePath ?? null;
  }

  mount(): void {
    if (this.layerEl.parentElement !== this.host) {
      this.host.appendChild(this.layerEl);
    }
  }

  async open(target: PreviewTarget): Promise<void> {
    if (this.editing && this.isDirty()) {
      this.confirmDiscard(() => {
        this.exitEditMode(false);
        void this.open(target);
      });
      return;
    }
    if (this.editing) this.exitEditMode(false);
    const file = this.app.vault.getAbstractFileByPath(target.filePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return;
    }
    this.target = target;
    this.titleEl.setText(file.basename);
    this.pathEl.setText(file.path);
    this.layerEl.addClass('is-open');
    this.layerEl.setAttr('aria-hidden', 'false');
    if (target.edit) {
      const entered = await this.enterEditMode(target);
      if (entered) return;
    }
    await this.renderFile(file, target, false);
    this.closeEl.focus({ preventScroll: true });
  }

  close(): void {
    this.pinned = false;
    this.updatePinButton();
    if (this.editing) this.exitEditMode(false);
    this.target = null;
    this.renderToken += 1;
    this.layerEl.removeClass('is-open');
    this.layerEl.setAttr('aria-hidden', 'true');
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  refresh(): void {
    if (!this.target || this.editing) return;
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      const target = this.target;
      if (!target || this.editing) return;
      const file = this.app.vault.getAbstractFileByPath(target.filePath);
      if (!(file instanceof TFile)) {
        this.close();
        return;
      }
      void this.renderFile(file, target, true);
    }, 220);
  }

  destroy(): void {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (this.editing) this.exitEditMode(false);
    this.host.ownerDocument.removeEventListener('keydown', this.keyHandler);
    this.host.ownerDocument.removeEventListener('keydown', this.captureKeyHandler, true);
    this.host.ownerDocument.removeEventListener('click', this.outsideClickHandler, true);
    this.host.ownerDocument.removeEventListener('focusin', this.outsideFocusHandler, true);
    this.unloadRenderer();
    this.layerEl.remove();
  }

  private setPinned(pinned: boolean): void {
    this.pinned = pinned;
    this.updatePinButton();
  }

  private updatePinButton(): void {
    const label = this.pinned
      ? t('取消固定（失焦后关闭）', 'Unpin (close when focus leaves)')
      : t('固定预览（失焦不关闭）', 'Pin preview (stay open when focus leaves)');
    this.pinEl.classList.toggle('is-active', this.pinned);
    this.pinEl.setAttr('aria-pressed', String(this.pinned));
    this.pinEl.setAttr('aria-label', label);
    this.pinEl.setAttr('title', label);
  }

  private confirmDiscard(onDiscard: () => void): void {
    if (this.discardPromptOpen) return;
    this.discardPromptOpen = true;
    new DiscardChangesModal(
      this.app,
      () => {
        this.discardPromptOpen = false;
        onDiscard();
      },
      () => {
        this.discardPromptOpen = false;
      },
    ).open();
  }

  private isDirty(): boolean {
    return this.editing && this.textareaEl.value !== this.baseContent;
  }

  private guardUnsaved(action: () => void): void {
    if (!this.editing) {
      action();
      return;
    }
    if (!this.isDirty()) {
      this.exitEditMode(false);
      action();
      return;
    }
    this.confirmDiscard(() => {
      this.exitEditMode(false);
      action();
    });
  }

  private requestExitEdit(): void {
    if (!this.editing) return;
    if (!this.isDirty()) {
      this.exitEditMode(true);
      return;
    }
    this.confirmDiscard(() => this.exitEditMode(true));
  }

  private async enterEditMode(target?: PreviewTarget): Promise<boolean> {
    const active = target ?? this.target;
    if (!active) return false;
    const file = this.app.vault.getAbstractFileByPath(active.filePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return false;
    }
    let content: string;
    try {
      content = await this.app.vault.read(file);
    } catch (error) {
      console.error('Task Loom: edit read failed', error);
      new Notice(t('读取笔记失败。', 'Could not read the note.'));
      return false;
    }
    if (!this.target || this.target.filePath !== active.filePath) return false;
    this.baseContent = content;
    this.textareaEl.value = content;
    this.editing = true;
    this.saving = false;
    this.app.keymap.pushScope(this.editScope);
    this.panelEl.addClass('is-editing');
    this.updateHeaderEditButton();
    this.updateEditState();
    const lines = content.split('\n');
    const lineIndex = this.findTargetLine(lines, active);
    let caretOffset = 0;
    if (lineIndex >= 0) {
      let offset = 0;
      for (let index = 0; index < lineIndex; index += 1) {
        offset += (lines[index]?.length ?? 0) + 1;
      }
      const lineEnd = offset + (lines[lineIndex]?.length ?? 0);
      caretOffset = lineEnd;
      this.textareaEl.setSelectionRange(lineEnd, lineEnd);
    } else {
      this.textareaEl.setSelectionRange(0, 0);
    }
    this.textareaEl.focus({ preventScroll: true });
    if (lineIndex >= 0) {
      const caretTop = this.measureCaretTop(content, caretOffset);
      this.textareaEl.scrollTop = Math.max(
        0,
        caretTop - this.textareaEl.clientHeight * 0.35,
      );
    } else {
      this.textareaEl.scrollTop = 0;
    }
    return true;
  }

  private measureCaretTop(content: string, offset: number): number {
    const doc = this.layerEl.ownerDocument;
    const win = doc.defaultView ?? window;
    const style = win.getComputedStyle(this.textareaEl);
    const mirror = doc.createElement('div');
    mirror.setAttr('aria-hidden', 'true');
    mirror.className = 'pl-editor-mirror';
    mirror.setCssProps({
      width: `${this.textareaEl.clientWidth}px`,
      padding: style.padding,
      'font-family': style.fontFamily,
      'font-size': style.fontSize,
      'font-weight': style.fontWeight,
      'font-style': style.fontStyle,
      'line-height': style.lineHeight,
      'letter-spacing': style.letterSpacing,
      'word-spacing': style.wordSpacing,
      'tab-size': style.tabSize,
      'overflow-wrap': style.overflowWrap,
      'word-break': style.wordBreak,
    });
    mirror.appendChild(doc.createTextNode(content.slice(0, offset)));
    const marker = doc.createElement('span');
    marker.textContent = '\u200b';
    mirror.appendChild(marker);
    mirror.appendChild(doc.createTextNode(content.slice(offset)));
    doc.body.appendChild(mirror);
    const top = marker.getBoundingClientRect().top - mirror.getBoundingClientRect().top;
    mirror.remove();
    return top;
  }

  private findTargetLine(lines: string[], target: PreviewTarget): number {
    const needle = target.highlightText?.trim();
    if (needle) {
      const matched = lines.findIndex((line) => line.includes(needle));
      if (matched >= 0) return matched;
    }
    if (target.line !== undefined && target.line >= 0 && target.line < lines.length) {
      return target.line;
    }
    return -1;
  }

  private exitEditMode(render: boolean): void {
    const wasEditing = this.editing;
    if (wasEditing) this.app.keymap.popScope(this.editScope);
    this.editing = false;
    this.saving = false;
    this.baseContent = '';
    this.textareaEl.value = '';
    this.panelEl.removeClass('is-editing');
    this.editBarEl.removeClass('is-dirty');
    this.updateHeaderEditButton();
    if (!render || !wasEditing) return;
    const target = this.target;
    if (!target) return;
    const file = this.app.vault.getAbstractFileByPath(target.filePath);
    if (file instanceof TFile) void this.renderFile(file, target, false);
  }

  private updateHeaderEditButton(): void {
    const label = this.editing
      ? t('保存修改', 'Save changes')
      : t('编辑笔记', 'Edit note');
    setIcon(this.editEl, this.editing ? 'check' : 'pencil');
    this.editEl.setAttr('aria-label', label);
    this.editEl.setAttr('title', label);
    this.editEl.setAttr('aria-pressed', String(this.editing));
    this.editEl.classList.toggle('is-active', this.editing);
  }

  private updateEditState(): void {
    const dirty = this.isDirty();
    this.editBarEl.classList.toggle('is-dirty', dirty);
    this.editStatusEl.setText(
      dirty
        ? t('未保存的修改', 'Unsaved changes')
        : t('编辑中 · Markdown 源码', 'Editing · Markdown source'),
    );
    this.saveEl.disabled = this.saving || !dirty;
  }

  private handleEditorKeydown(event: KeyboardEvent): void {
    if (event.key === 'Tab') {
      event.preventDefault();
      const next = changeIndent(
        {
          value: this.textareaEl.value,
          selectionStart: this.textareaEl.selectionStart,
          selectionEnd: this.textareaEl.selectionEnd,
        },
        event.shiftKey,
      );
      if (next.value !== this.textareaEl.value) {
        this.textareaEl.value = next.value;
        this.textareaEl.setSelectionRange(next.selectionStart, next.selectionEnd);
        this.updateEditState();
      }
      return;
    }
  }

  private async save(): Promise<void> {
    if (!this.editing || this.saving) return;
    const target = this.target;
    if (!target) return;
    const file = this.app.vault.getAbstractFileByPath(target.filePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return;
    }
    const next = this.textareaEl.value;
    if (next === this.baseContent) {
      this.exitEditMode(true);
      return;
    }
    const expected = this.baseContent;
    this.saving = true;
    this.updateEditState();
    try {
      await this.app.vault.process(file, (current) => {
        if (current !== expected) throw new Error('TASK_LOOM_CONFLICT');
        return next;
      });
    } catch (error) {
      this.saving = false;
      this.updateEditState();
      console.error('Task Loom: save note failed', error);
      const conflict = error instanceof Error && error.message === 'TASK_LOOM_CONFLICT';
      new Notice(
        conflict
          ? t(
            '保存失败：笔记已在其他地方被修改。请取消后重新打开编辑。',
            'Could not save: the note changed elsewhere. Cancel and reopen the editor.',
          )
          : t('保存失败，请重试。', 'Could not save the note. Try again.'),
      );
      return;
    }
    this.saving = false;
    this.baseContent = next;
    this.exitEditMode(false);
    new Notice(t('已保存。', 'Saved.'));
    await this.renderFile(file, target, false);
    this.options.onNoteSaved?.(file.path);
  }

  private createHeadButton(
    parent: HTMLElement,
    icon: string,
    label: string,
  ): HTMLButtonElement {
    const button = parent.createEl('button', {
      cls: 'pl-icon-btn pl-drawer-action',
      attr: {
        type: 'button',
        'aria-label': label,
        title: label,
      },
    });
    setIcon(button, icon);
    return button;
  }

  private unloadRenderer(): void {
    if (this.renderComponent) {
      this.component.removeChild(this.renderComponent);
      this.renderComponent = null;
    }
  }

  private async renderFile(
    file: TFile,
    target: PreviewTarget,
    preserveScroll: boolean,
  ): Promise<void> {
    const token = ++this.renderToken;
    const previousScroll = preserveScroll ? this.bodyEl.scrollTop : 0;
    let content: string;
    try {
      content = await this.app.vault.cachedRead(file);
    } catch (error) {
      console.error('Task Loom: preview read failed', error);
      new Notice(t('读取笔记失败。', 'Could not read the note.'));
      return;
    }
    if (token !== this.renderToken) return;

    this.unloadRenderer();
    const renderer = new Component();
    this.component.addChild(renderer);
    this.renderComponent = renderer;
    this.bodyEl.empty();
    await MarkdownRenderer.render(this.app, content, this.bodyEl, file.path, renderer);
    if (token !== this.renderToken) return;

    if (preserveScroll) {
      this.bodyEl.scrollTop = previousScroll;
      return;
    }
    if (target.highlightText) {
      this.scrollToTask(target.highlightText);
    } else if (target.line !== undefined && target.line > 0) {
      this.scrollToNearestLine(target.line);
    } else {
      this.bodyEl.scrollTop = 0;
    }
  }

  private scrollToTask(highlightText: string): void {
    const needle = highlightText.trim();
    if (!needle) {
      this.bodyEl.scrollTop = 0;
      return;
    }
    const items = [...this.bodyEl.querySelectorAll('li')].filter(
      (item) => item.querySelector('input.task-list-item-checkbox, input[type="checkbox"]') !== null,
    );
    const matches = items.filter((item) => item.textContent?.includes(needle));
    if (matches.length === 0) return;
    matches.sort(
      (a, b) => (a.textContent?.length ?? 0) - (b.textContent?.length ?? 0),
    );
    const hit = matches[0];
    if (!hit) return;
    hit.addClass('pl-drawer-hit');
    const bodyRect = this.bodyEl.getBoundingClientRect();
    const hitRect = hit.getBoundingClientRect();
    const itemOffsetTop = hitRect.top - bodyRect.top + this.bodyEl.scrollTop;
    this.bodyEl.scrollTop = centerScrollTop(
      this.bodyEl.scrollTop,
      this.bodyEl.clientHeight,
      this.bodyEl.scrollHeight,
      itemOffsetTop,
      hitRect.height,
    );
  }

  private scrollToNearestLine(line: number): void {
    const lines = [...this.bodyEl.children];
    if (lines.length === 0) return;
    const ratio = Math.max(0, Math.min(1, (line - 1) / Math.max(line, 40)));
    const height = Math.max(0, this.bodyEl.scrollHeight - this.bodyEl.clientHeight);
    this.bodyEl.scrollTop = Math.round(height * ratio);
  }

  private handleBodyClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const anchor = target.closest('a');
    if (!anchor) return;
    const href = anchor.getAttribute('data-href') ?? anchor.getAttribute('href');
    if (!href) return;
    if (anchor.classList.contains('internal-link')) {
      event.preventDefault();
      event.stopPropagation();
      const current = this.target?.filePath ?? '';
      const linked = this.app.metadataCache.getFirstLinkpathDest(href, current);
      if (linked) {
        void this.open({ filePath: linked.path });
      } else {
        void this.app.workspace.openLinkText(href, current, true);
        this.close();
      }
      return;
    }
    if (anchor.classList.contains('external-link') || /^https?:\/\//i.test(href)) {
      event.preventDefault();
      event.stopPropagation();
      window.open(href, '_blank');
      return;
    }
    if (href.startsWith('#')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
}
