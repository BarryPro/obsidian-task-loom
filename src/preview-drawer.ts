import {
  App,
  Component,
  MarkdownRenderer,
  MarkdownView,
  Notice,
  Scope,
  TFile,
  WorkspaceLeaf,
  WorkspaceSplit,
  setIcon,
} from 'obsidian';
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

const OVERLAY_SELECTOR = [
  '.modal-container',
  '.menu',
  '.suggestion-container',
  '.popover',
  '.prompt',
  '.notice-container',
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
  ownerLeaf?: WorkspaceLeaf;
}

type EditMode = 'live' | 'source';

type DetachedSplit = WorkspaceSplit & { containerEl: HTMLElement };

type WorkspaceSplitCtor = new (
  workspace: App['workspace'],
  direction: 'vertical' | 'horizontal',
) => DetachedSplit;

interface WritableSplitRoot {
  getRoot: () => WorkspaceSplit;
  getContainer: () => WorkspaceSplit;
}

interface ActiveLeafControl {
  activeLeaf: WorkspaceLeaf | null;
  setActiveLeaf(leaf: WorkspaceLeaf, pushHistory?: boolean, focus?: boolean): void;
}

export class PreviewDrawer {
  readonly layerEl: HTMLElement;
  private readonly panelEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly pathEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly editorHostEl: HTMLElement;
  private readonly editStatusEl: HTMLElement;
  private readonly liveModeEl: HTMLButtonElement;
  private readonly sourceModeEl: HTMLButtonElement;
  private readonly editEl: HTMLButtonElement;
  private readonly pinEl: HTMLButtonElement;
  private readonly openInTabEl: HTMLButtonElement;
  private readonly closeEl: HTMLButtonElement;
  private readonly doneEl: HTMLButtonElement;
  private readonly keyHandler: (event: KeyboardEvent) => void;
  private readonly outsideClickHandler: (event: MouseEvent) => void;
  private readonly outsideFocusHandler: (event: FocusEvent) => void;
  private readonly editScope = new Scope();
  private renderComponent: Component | null = null;
  private target: PreviewTarget | null = null;
  private renderToken = 0;
  private refreshTimer: number | null = null;
  private editing = false;
  private exiting = false;
  private editMode: EditMode = 'live';
  private embeddedLeaf: WorkspaceLeaf | null = null;
  private embeddedSplit: DetachedSplit | null = null;
  private embeddedView: MarkdownView | null = null;
  private scopeActive = false;
  private pinned = false;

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

    const editorEl = this.panelEl.createDiv({ cls: 'pl-drawer-editor' });
    this.editorHostEl = editorEl.createDiv({ cls: 'pl-drawer-editor-host' });
    const editBarEl = editorEl.createDiv({ cls: 'pl-drawer-edit-bar' });
    this.editStatusEl = editBarEl.createSpan({ cls: 'pl-drawer-edit-status' });
    const modes = editBarEl.createDiv({ cls: 'pl-drawer-edit-modes' });
    this.liveModeEl = modes.createEl('button', {
      cls: 'pl-drawer-mode-btn is-active',
      text: t('实时预览', 'Live preview'),
      attr: { type: 'button' },
    });
    this.sourceModeEl = modes.createEl('button', {
      cls: 'pl-drawer-mode-btn',
      text: t('源码', 'Source'),
      attr: { type: 'button' },
    });
    this.doneEl = editBarEl.createEl('button', {
      cls: 'pl-drawer-edit-btn is-primary',
      text: t('完成', 'Done'),
      attr: { type: 'button' },
    });

    this.editEl.addEventListener('click', () => {
      if (this.editing) {
        void this.exitEditMode(true);
      } else {
        void this.enterEditMode();
      }
    });
    this.pinEl.addEventListener('click', () => {
      this.setPinned(!this.pinned);
    });
    this.liveModeEl.addEventListener('click', () => {
      void this.setEditMode('live');
    });
    this.sourceModeEl.addEventListener('click', () => {
      void this.setEditMode('source');
    });
    this.doneEl.addEventListener('click', () => {
      void this.exitEditMode(true);
    });
    this.closeEl.addEventListener('click', () => {
      void this.close();
    });
    this.openInTabEl.addEventListener('click', () => {
      const target = this.target;
      if (!target) return;
      void (async () => {
        if (this.editing) {
          const ok = await this.exitEditMode(false);
          if (!ok) return;
        }
        this.options.onOpenInTab(target);
        await this.close();
      })();
    });
    this.bodyEl.addEventListener('click', (event) => this.handleBodyClick(event), true);
    this.outsideClickHandler = (event: MouseEvent) => {
      if (!this.isOpen || this.pinned) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (this.panelEl.contains(target)) return;
      if (target.instanceOf(Element) && target.closest(OVERLAY_SELECTOR)) return;
      if (host.ownerDocument.querySelector('.modal-container, .menu')) return;
      if (target.instanceOf(Element) && target.closest(PREVIEW_TRIGGER_SELECTOR)) return;
      void this.close();
    };
    this.outsideFocusHandler = (event: FocusEvent) => {
      if (!this.isOpen || this.pinned) return;
      const target = event.target;
      if (!(target instanceof Node) || target === host.ownerDocument.body) return;
      if (this.panelEl.contains(target)) return;
      if (target.instanceOf(Element) && target.closest(OVERLAY_SELECTOR)) return;
      if (host.ownerDocument.querySelector('.modal-container, .menu')) return;
      if (target.instanceOf(Element) && target.closest(PREVIEW_TRIGGER_SELECTOR)) return;
      void this.close();
    };
    this.keyHandler = (event: KeyboardEvent) => {
      if (!this.isOpen) return;
      if (host.ownerDocument.querySelector('.modal-container, .menu')) return;
      if (this.editing) {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          void this.exitEditMode(true);
        }
        return;
      }
      if (event.key !== 'Escape' || this.pinned) return;
      event.preventDefault();
      event.stopPropagation();
      void this.close();
    };
    this.editScope.register(['Mod'], 's', (event) => {
      if (!this.editing) return;
      event.preventDefault();
      void this.saveEmbedded(true);
      return false;
    });
    host.ownerDocument.addEventListener('keydown', this.keyHandler);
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
    if (this.editing) {
      const ok = await this.exitEditMode(false);
      if (!ok) return;
    }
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

  async close(): Promise<void> {
    if (this.editing) {
      const ok = await this.exitEditMode(false);
      if (!ok) return;
    }
    this.pinned = false;
    this.updatePinButton();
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
        void this.close();
        return;
      }
      void this.renderFile(file, target, true);
    }, 220);
  }

  async destroy(): Promise<void> {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (this.editing) {
      const view = this.embeddedView;
      if (view) {
        try {
          await view.save();
        } catch (error) {
          console.error('Task Loom: save note failed on drawer destroy', error);
        }
      }
      this.editing = false;
      this.teardownEmbeddedEditor();
    }
    this.host.ownerDocument.removeEventListener('keydown', this.keyHandler);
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

  private async enterEditMode(target?: PreviewTarget): Promise<boolean> {
    const active = target ?? this.target;
    if (!active) return false;
    if (this.editing) return true;
    const file = this.app.vault.getAbstractFileByPath(active.filePath);
    if (!(file instanceof TFile)) {
      new Notice(t('找不到原笔记，可能已被移动或删除。', 'The source note was moved or deleted.'));
      return false;
    }
    this.editing = true;
    this.pushEditScope();
    this.panelEl.addClass('is-editing');
    this.updateHeaderEditButton();
    this.editStatusEl.setText(t('正在打开编辑器…', 'Opening editor…'));
    let leaf: WorkspaceLeaf | null = null;
    let split: DetachedSplit | null = null;
    try {
      split = this.createEmbeddedSplit();
      leaf = this.createDetachedLeaf(split);
      await leaf.openFile(file, {
        active: false,
        state: {
          mode: 'source',
          source: this.editMode === 'source',
        },
      });
    } catch (error) {
      console.error('Task Loom: could not open embedded editor', error);
      if (leaf) leaf.detach();
      if (split) split.containerEl.remove();
      this.resetEditState();
      new Notice(t('无法打开实时预览编辑器，请重试或在新标签页中打开。', 'Could not open the live preview editor. Try again or open the note in a new tab.'));
      return false;
    }
    if (!this.target || this.target.filePath !== active.filePath || !this.editing) {
      leaf.detach();
      split.containerEl.remove();
      return false;
    }
    if (!(leaf.view instanceof MarkdownView)) {
      leaf.detach();
      split.containerEl.remove();
      this.resetEditState();
      new Notice(t('无法打开实时预览编辑器，请重试或在新标签页中打开。', 'Could not open the live preview editor. Try again or open the note in a new tab.'));
      return false;
    }
    this.embeddedLeaf = leaf;
    this.embeddedSplit = split;
    this.embeddedView = leaf.view;
    leaf.view.containerEl.addClass('pl-drawer-embed-view');
    const lines = leaf.view.getViewData().split('\n');
    const lineIndex = this.findTargetLine(lines, active);
    const editor = leaf.view.editor;
    if (lineIndex >= 0) {
      const lineText = lines[lineIndex] ?? '';
      editor.setCursor({ line: lineIndex, ch: lineText.length });
      editor.scrollIntoView(
        {
          from: { line: lineIndex, ch: 0 },
          to: { line: lineIndex, ch: lineText.length },
        },
        true,
      );
    } else {
      editor.setCursor({ line: 0, ch: 0 });
    }
    this.updateEditState();
    window.setTimeout(() => {
      if (this.embeddedView === leaf.view) editor.focus();
    }, 30);
    return true;
  }

  private createEmbeddedSplit(): DetachedSplit {
    const workspace = this.app.workspace;
    const SplitCtor = WorkspaceSplit as unknown as WorkspaceSplitCtor;
    const split = new SplitCtor(workspace, 'vertical');
    const writable = split as unknown as WritableSplitRoot;
    writable.getRoot = () => workspace.rootSplit;
    writable.getContainer = () => workspace.rootSplit;
    split.containerEl.addClass('pl-drawer-embed');
    this.editorHostEl.appendChild(split.containerEl);
    return split;
  }

  private createDetachedLeaf(split: DetachedSplit): WorkspaceLeaf {
    const workspace = this.app.workspace;
    const control = workspace as unknown as ActiveLeafControl;
    const originalSetActiveLeaf = control.setActiveLeaf.bind(control);
    control.setActiveLeaf = () => undefined;
    try {
      return workspace.createLeafInParent(split, 0);
    } finally {
      control.setActiveLeaf = originalSetActiveLeaf;
    }
  }

  private teardownEmbeddedEditor(): void {
    this.popEditScope();
    const leaf = this.embeddedLeaf;
    const split = this.embeddedSplit;
    this.embeddedLeaf = null;
    this.embeddedSplit = null;
    this.embeddedView = null;
    if (leaf) {
      const workspace = this.app.workspace;
      const control = workspace as unknown as ActiveLeafControl;
      if (control.activeLeaf === leaf) {
        const owner = this.options.ownerLeaf;
        if (owner && owner !== leaf && owner.view) {
          control.setActiveLeaf(owner, false, false);
        } else {
          control.activeLeaf = null;
        }
      }
      try {
        leaf.detach();
      } catch (error) {
        console.error('Task Loom: failed to detach embedded editor', error);
      }
    }
    if (split) split.containerEl.remove();
    this.editorHostEl.empty();
  }

  private resetEditState(): void {
    this.popEditScope();
    this.editing = false;
    this.exiting = false;
    this.panelEl.removeClass('is-editing');
    this.updateHeaderEditButton();
  }

  private pushEditScope(): void {
    if (this.scopeActive) return;
    this.app.keymap.pushScope(this.editScope);
    this.scopeActive = true;
  }

  private popEditScope(): void {
    if (!this.scopeActive) return;
    this.app.keymap.popScope(this.editScope);
    this.scopeActive = false;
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

  private async exitEditMode(render: boolean): Promise<boolean> {
    if (!this.editing) return true;
    if (this.exiting) return false;
    this.exiting = true;
    try {
      const view = this.embeddedView;
      if (view) {
        try {
          await view.save();
        } catch (error) {
          console.error('Task Loom: save note failed', error);
          new Notice(t('保存失败，请重试。', 'Could not save the note. Try again.'));
          return false;
        }
      }
      const savedPath = this.target?.filePath ?? null;
      this.editing = false;
      this.teardownEmbeddedEditor();
      this.panelEl.removeClass('is-editing');
      this.updateHeaderEditButton();
      this.updateEditState();
      if (savedPath) this.options.onNoteSaved?.(savedPath);
      if (render && this.target) {
        const file = this.app.vault.getAbstractFileByPath(this.target.filePath);
        if (file instanceof TFile) await this.renderFile(file, this.target, false);
      }
      return true;
    } finally {
      this.exiting = false;
    }
  }

  private async setEditMode(mode: EditMode): Promise<void> {
    if (this.editMode === mode) return;
    this.editMode = mode;
    this.updateEditState();
    const view = this.embeddedView;
    if (!view) return;
    const cursor = view.editor.getCursor();
    const scrollTop = view.editor.getScrollInfo().top;
    await view.setState(
      { mode: 'source', source: mode === 'source' },
      { history: false },
    );
    if (this.embeddedView !== view) return;
    view.editor.setCursor(cursor);
    view.editor.scrollTo(0, scrollTop);
    view.editor.focus();
    this.updateEditState();
  }

  private async saveEmbedded(showNotice: boolean): Promise<boolean> {
    const view = this.embeddedView;
    if (!view || !this.editing) return false;
    try {
      await view.save();
      if (showNotice) new Notice(t('已保存。', 'Saved.'));
      return true;
    } catch (error) {
      console.error('Task Loom: save note failed', error);
      new Notice(t('保存失败，请重试。', 'Could not save the note. Try again.'));
      return false;
    }
  }

  private updateHeaderEditButton(): void {
    const label = this.editing
      ? t('完成编辑', 'Finish editing')
      : t('编辑笔记', 'Edit note');
    setIcon(this.editEl, this.editing ? 'check' : 'pencil');
    this.editEl.setAttr('aria-label', label);
    this.editEl.setAttr('title', label);
    this.editEl.setAttr('aria-pressed', String(this.editing));
    this.editEl.classList.toggle('is-active', this.editing);
  }

  private updateEditState(): void {
    this.editStatusEl.setText(
      this.editMode === 'live'
        ? t('实时预览 · 自动保存', 'Live preview · autosave')
        : t('源码 · 自动保存', 'Source · autosave'),
    );
    for (const [button, mode] of [
      [this.liveModeEl, 'live'],
      [this.sourceModeEl, 'source'],
    ] as const) {
      const active = this.editMode === mode;
      button.classList.toggle('is-active', active);
      button.setAttr('aria-pressed', String(active));
    }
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
        void this.close();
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
