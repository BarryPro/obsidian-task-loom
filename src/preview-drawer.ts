import { App, Component, MarkdownRenderer, Notice, TFile, setIcon } from 'obsidian';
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
}

export interface PreviewDrawerOptions {
  onOpenInTab: (target: PreviewTarget) => void;
}

export class PreviewDrawer {
  readonly layerEl: HTMLElement;
  private readonly panelEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly pathEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly pinEl: HTMLButtonElement;
  private readonly openInTabEl: HTMLButtonElement;
  private readonly closeEl: HTMLButtonElement;
  private readonly keyHandler: (event: KeyboardEvent) => void;
  private readonly outsideClickHandler: (event: MouseEvent) => void;
  private readonly outsideFocusHandler: (event: FocusEvent) => void;
  private renderComponent: Component | null = null;
  private target: PreviewTarget | null = null;
  private renderToken = 0;
  private refreshTimer: number | null = null;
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

    this.pinEl.addEventListener('click', () => {
      this.setPinned(!this.pinned);
    });
    this.closeEl.addEventListener('click', () => this.close());
    this.openInTabEl.addEventListener('click', () => {
      const target = this.target;
      if (!target) return;
      this.options.onOpenInTab(target);
      this.close();
    });
    this.bodyEl.addEventListener('click', (event) => this.handleBodyClick(event), true);
    this.outsideClickHandler = (event: MouseEvent) => {
      if (!this.isOpen || this.pinned) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (this.panelEl.contains(target)) return;
      if (target.instanceOf(Element) && target.closest(PREVIEW_TRIGGER_SELECTOR)) return;
      this.close();
    };
    this.outsideFocusHandler = (event: FocusEvent) => {
      if (!this.isOpen || this.pinned) return;
      const target = event.target;
      if (!(target instanceof Node) || target === host.ownerDocument.body) return;
      if (this.panelEl.contains(target)) return;
      if (target.instanceOf(Element) && target.closest(PREVIEW_TRIGGER_SELECTOR)) return;
      this.close();
    };
    this.keyHandler = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !this.isOpen || this.pinned) return;
      if (host.ownerDocument.querySelector('.modal-container, .menu')) return;
      event.preventDefault();
      event.stopPropagation();
      this.close();
    };
    host.ownerDocument.addEventListener('keydown', this.keyHandler);
    host.ownerDocument.addEventListener('click', this.outsideClickHandler, true);
    host.ownerDocument.addEventListener('focusin', this.outsideFocusHandler, true);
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
    await this.renderFile(file, target, false);
    this.closeEl.focus({ preventScroll: true });
  }

  close(): void {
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
    if (!this.target) return;
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      const target = this.target;
      if (!target) return;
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
