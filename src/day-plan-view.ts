import { ItemView, Menu, Notice, setIcon, WorkspaceLeaf } from 'obsidian';
import {
  buildDayPlan,
  countDayPlanStats,
  moveTimeTarget,
  placeTimeTarget,
  resizeTimeTarget,
  resolveTaskTime,
  selectionRangeFromDrag,
} from './day-plan.ts';
import type { DayPlanBlock, DaySelectionRange } from './day-plan.ts';
import { addDays, formatLongDate, isValidIsoDate, todayIso } from './dates.ts';
import { isChinese, t } from './i18n.ts';
import type { TaskNode } from './types.ts';
import {
  DAY_PLAN_MINUTES_PER_DAY,
  DAY_PLAN_SNAP_MINUTES,
  clampMinutes,
  defaultStartForDate,
  minutesToTime,
  resolveDayPlanActiveMinutes,
  snapMinutes,
  stripTimePrefix,
  timeToMinutes,
} from './time.ts';
import {
  accentClass,
  canUseNativeDrag,
  createCheckButton,
  createIconButton,
} from './views/context.ts';
import type TaskLoomPlugin from './main.ts';

export const VIEW_TYPE_TASK_LOOM_DAY = 'task-loom-day-plan';

const HOUR_HEIGHT = 64;
const GUTTER_WIDTH = 46;
const MIN_BLOCK_HEIGHT = 30;
const SELECTION_MOVE_TOLERANCE = 5;
const SELECTION_EDGE_SCROLL = 36;
const SELECTION_SCROLL_MAX_STEP = 14;
const TOUCH_SELECTION_HOLD_MS = 380;
const TOUCH_SELECTION_MOVE_TOLERANCE = 10;

interface DayDragPayload {
  taskId: string;
  mode: 'move' | 'place';
  durationMin: number;
  offsetMin: number;
}

interface DayQuickDraft {
  startMin: number;
  endMin: number;
  title: string;
}

function dayPlanTitle(task: TaskNode): string {
  const title = stripTimePrefix(task.displayText).trim();
  return title || t('（未命名任务）', '(Untitled task)');
}

function formatDurationLabel(minutes: number): string {
  const value = Math.max(1, Math.round(minutes));
  if (value < 60) return t(`${value} 分钟`, `${value} min`);
  if (value % 60 === 0) {
    const hours = value / 60;
    return t(`${hours} 小时`, `${hours} h`);
  }
  const hours = (value / 60).toFixed(1);
  return t(`${hours} 小时`, `${hours} h`);
}

function closestInEvent(event: Event, selector: string): Element | null {
  const target = event.target;
  if (target === null || typeof target !== 'object') return null;
  const node = target as Node;
  if (typeof node.instanceOf !== 'function' || !node.instanceOf(Element)) return null;
  return (target as Element).closest(selector);
}

export class DayPlanView extends ItemView {
  private readonly plugin: TaskLoomPlugin;
  private rootEl: HTMLElement | null = null;
  private nowLineEl: HTMLElement | null = null;
  private dropLineEl: HTMLElement | null = null;
  private selectedDate = todayIso();
  private followToday = true;
  private untimedCollapsed = false;
  private renderTimer: number | null = null;
  private clockTimer: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private renderGeneration = 0;
  private savedScrollTop = 0;
  private firstBlockStartMin: number | null = null;
  private pendingScroll: 'now' | 'first' | null = 'now';
  private drag: DayDragPayload | null = null;
  private windowStartMin = 8 * 60;
  private windowEndMin = 1440;
  private quickDraft: DayQuickDraft | null = null;
  private quickBarEl: HTMLElement | null = null;
  private quickOutsideHandler: ((event: PointerEvent) => void) | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: TaskLoomPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_TASK_LOOM_DAY;
  }

  getDisplayText(): string {
    return t('日计划', 'Day plan');
  }

  getIcon(): string {
    return 'clock';
  }

  async onOpen(): Promise<void> {
    this.contentEl.addClass('task-loom-view', 'task-loom-day-view');
    this.rootEl = this.contentEl.createDiv({ cls: 'pl-view pl-day-view' });
    this.plugin.dayViews.add(this);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.tryApplyPendingScroll();
      });
      this.resizeObserver.observe(this.contentEl);
    }
    this.clockTimer = window.setInterval(() => this.handleClockTick(), 30_000);
    await this.plugin.store.ensureLoaded();
    this.render();
  }

  async onClose(): Promise<void> {
    this.renderGeneration += 1;
    this.plugin.dayViews.delete(this);
    if (this.renderTimer !== null) {
      window.clearTimeout(this.renderTimer);
      this.renderTimer = null;
    }
    if (this.clockTimer !== null) {
      window.clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    this.removeQuickOutsideListener();
    this.quickDraft = null;
    this.quickBarEl = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.rootEl = null;
    this.nowLineEl = null;
    this.dropLineEl = null;
  }

  requestRender(): void {
    if (this.renderTimer !== null) return;
    this.renderTimer = window.setTimeout(() => {
      this.renderTimer = null;
      this.render();
    }, 24);
  }

  private handleClockTick(): void {
    const today = todayIso();
    if (this.followToday && today !== this.selectedDate) {
      this.clearQuickDraft(false);
      this.selectedDate = today;
      this.pendingScroll = 'now';
      this.savedScrollTop = 0;
      this.render();
      return;
    }
    this.updateNowLine();
  }

  private setDate(iso: string): void {
    if (!isValidIsoDate(iso)) return;
    this.clearQuickDraft(false);
    const today = todayIso();
    this.selectedDate = iso;
    this.followToday = iso === today;
    this.savedScrollTop = 0;
    this.pendingScroll = iso === today ? 'now' : 'first';
    this.render();
  }

  private render(): void {
    const host = this.rootEl;
    if (!host) return;
    const today = todayIso();
    if (this.followToday && today !== this.selectedDate) {
      this.clearQuickDraft(false);
      this.selectedDate = today;
      this.pendingScroll = 'now';
    }
    host.empty();
    this.quickBarEl = null;
    this.renderGeneration += 1;
    const generation = this.renderGeneration;

    const settings = this.plugin.settings;
    const tasks = this.plugin.store.getTasks();
    const activeRange = resolveDayPlanActiveMinutes(
      settings.dayPlanActiveStart,
      settings.dayPlanActiveEnd,
    );
    const layout = buildDayPlan(
      tasks,
      this.selectedDate,
      activeRange.startMin,
      activeRange.endMin,
      settings.dayPlanDefaultMinutes,
    );
    this.windowStartMin = layout.windowStartMin;
    this.windowEndMin = layout.windowEndMin;
    this.firstBlockStartMin = layout.blocks[0]?.startMin ?? null;
    const stats = countDayPlanStats(layout);
    const chinese = isChinese();

    const root = host.createDiv({ cls: 'pl-root pl-day-root' });
    this.renderHeader(root, stats, today, chinese);

    if (layout.untimed.length > 0) {
      this.renderUntimed(root, layout.untimed);
    }

    const schedule = root.createDiv({ cls: 'pl-day-schedule' });
    if (layout.blocks.length === 0) {
      const banner = schedule.createDiv({ cls: 'pl-day-empty-banner' });
      banner.createDiv({
        cls: 'pl-day-empty-title',
        text: t('这一天还没有定时任务', 'No timed tasks for this day'),
      });
      banner.createDiv({
        cls: 'pl-day-empty-desc',
        text: canUseNativeDrag()
          ? t('点击时段或按住拖动选择时间跨度，松开后直接输入任务名称。', 'Click a slot or drag to select a time range, then type a task name.')
          : t('点击时段新建任务；长按后拖动可选择时间跨度。', 'Tap a slot to create a task; press and hold, then drag to pick a range.'),
      });
    }

    const grid = schedule.createDiv({ cls: 'pl-day-grid' });
    const totalMinutes = layout.windowEndMin - layout.windowStartMin;
    const gridHeight = (totalMinutes / 60) * HOUR_HEIGHT;
    grid.style.height = `${gridHeight}px`;
    this.renderGridLines(grid, layout.windowStartMin, layout.windowEndMin, gridHeight);

    const nowLine = grid.createDiv({ cls: 'pl-day-now' });
    nowLine.createSpan({ cls: 'pl-day-now-dot' });
    nowLine.createSpan({ cls: 'pl-day-now-label' });
    this.nowLineEl = nowLine;

    const dropLine = grid.createDiv({ cls: 'pl-day-drop-line is-hidden' });
    dropLine.createSpan({ cls: 'pl-day-drop-label' });
    this.dropLineEl = dropLine;

    for (const block of layout.blocks) {
      this.renderBlock(grid, block, layout.windowStartMin);
    }

    const selection = grid.createDiv({ cls: 'pl-day-selection' });
    const selectionLabel = selection.createSpan({ cls: 'pl-day-selection-label' });
    const showSelection = (range: DaySelectionRange): void => {
      const top = ((range.startMin - this.windowStartMin) / 60) * HOUR_HEIGHT;
      const height = ((range.endMin - range.startMin) / 60) * HOUR_HEIGHT;
      selection.style.top = `${top}px`;
      selection.style.height = `${Math.max(12, height)}px`;
      selectionLabel.textContent = `${minutesToTime(range.startMin)}–${minutesToTime(range.endMin)}`;
      selection.classList.add('is-active');
    };
    const hideSelection = (): void => {
      selection.classList.remove('is-active');
      grid.classList.remove('is-selecting');
    };

    const clampAnchor = (minutes: number): number => clampMinutes(
      snapMinutes(minutes, DAY_PLAN_SNAP_MINUTES),
      0,
      DAY_PLAN_MINUTES_PER_DAY - DAY_PLAN_SNAP_MINUTES,
    );
    let suppressClick = false;

    interface GridSelectState {
      pointerId: number;
      anchorMin: number;
      startX: number;
      startY: number;
      pointerY: number;
      moved: boolean;
    }
    let selectState: GridSelectState | null = null;
    let selectFrame: number | null = null;

    const updateSelection = (): void => {
      if (!selectState) return;
      showSelection(selectionRangeFromDrag(
        selectState.anchorMin,
        this.minutesAtClientY(grid, selectState.pointerY),
        selectState.moved,
        settings.dayPlanDefaultMinutes,
      ));
    };
    const stopAutoScroll = (): void => {
      if (selectFrame !== null) {
        grid.win.cancelAnimationFrame(selectFrame);
        selectFrame = null;
      }
    };
    const autoScrollTick = (): void => {
      selectFrame = null;
      if (!selectState || !selectState.moved) return;
      const rect = schedule.getBoundingClientRect();
      const pointerY = selectState.pointerY;
      let delta = 0;
      if (pointerY < rect.top + SELECTION_EDGE_SCROLL) {
        delta = -Math.ceil((rect.top + SELECTION_EDGE_SCROLL - pointerY) / 2);
      } else if (pointerY > rect.bottom - SELECTION_EDGE_SCROLL) {
        delta = Math.ceil((pointerY - (rect.bottom - SELECTION_EDGE_SCROLL)) / 2);
      }
      if (delta !== 0) {
        const before = schedule.scrollTop;
        schedule.scrollTop = before + Math.max(
          -SELECTION_SCROLL_MAX_STEP,
          Math.min(SELECTION_SCROLL_MAX_STEP, delta),
        );
        if (schedule.scrollTop !== before) updateSelection();
      }
      selectFrame = grid.win.requestAnimationFrame(autoScrollTick);
    };

    grid.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.pointerType === 'touch') return;
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('.pl-day-block, .pl-day-quick, button, input, textarea, select')) return;
      selectState = {
        pointerId: event.pointerId,
        anchorMin: clampAnchor(this.minutesAtClientY(grid, event.clientY)),
        startX: event.clientX,
        startY: event.clientY,
        pointerY: event.clientY,
        moved: false,
      };
      suppressClick = false;
      hideSelection();
      try {
        grid.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is best-effort across embedded views.
      }
      event.preventDefault();
    });
    grid.addEventListener('pointermove', (event) => {
      if (!selectState || selectState.pointerId !== event.pointerId) return;
      selectState.pointerY = event.clientY;
      if (!selectState.moved) {
        const moved = Math.hypot(
          event.clientX - selectState.startX,
          event.clientY - selectState.startY,
        );
        if (moved < SELECTION_MOVE_TOLERANCE) return;
        selectState.moved = true;
        grid.classList.add('is-selecting');
        selectFrame = grid.win.requestAnimationFrame(autoScrollTick);
      }
      updateSelection();
      event.preventDefault();
    });
    const finishSelect = (event: PointerEvent, cancelled: boolean): void => {
      if (!selectState || selectState.pointerId !== event.pointerId) return;
      const state = selectState;
      selectState = null;
      stopAutoScroll();
      try {
        if (grid.hasPointerCapture(event.pointerId)) {
          grid.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore capture release errors on cancelled pointers.
      }
      hideSelection();
      if (cancelled) return;
      suppressClick = true;
      window.setTimeout(() => {
        suppressClick = false;
      }, 0);
      const range = selectionRangeFromDrag(
        state.anchorMin,
        this.minutesAtClientY(grid, event.clientY),
        state.moved,
        settings.dayPlanDefaultMinutes,
      );
      event.preventDefault();
      this.openQuickDraft(range.startMin, range.endMin);
    };
    grid.addEventListener('pointerup', (event) => finishSelect(event, false));
    grid.addEventListener('pointercancel', (event) => finishSelect(event, true));

    interface TouchSelectState {
      identifier: number;
      timer: number;
      startX: number;
      startY: number;
      anchorMin: number;
      active: boolean;
      currentY: number;
    }
    let touchSelect: TouchSelectState | null = null;
    const findTouch = (list: TouchList, id: number): Touch | null => {
      for (let index = 0; index < list.length; index += 1) {
        const touch = list.item(index);
        if (touch && touch.identifier === id) return touch;
      }
      return null;
    };
    const cancelTouchSelect = (): void => {
      if (!touchSelect) return;
      window.clearTimeout(touchSelect.timer);
      touchSelect = null;
      hideSelection();
    };
    grid.addEventListener('touchstart', (event) => {
      if (event.touches.length !== 1) {
        cancelTouchSelect();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('.pl-day-block, .pl-day-quick, button, input, textarea, select')) return;
      const touch = event.touches[0];
      if (!touch) return;
      cancelTouchSelect();
      const session: TouchSelectState = {
        identifier: touch.identifier,
        timer: 0,
        startX: touch.clientX,
        startY: touch.clientY,
        anchorMin: clampAnchor(this.minutesAtClientY(grid, touch.clientY)),
        active: false,
        currentY: touch.clientY,
      };
      session.timer = window.setTimeout(() => {
        if (touchSelect !== session) return;
        session.active = true;
        grid.classList.add('is-selecting');
        if (typeof grid.win.navigator.vibrate === 'function') {
          try {
            grid.win.navigator.vibrate(8);
          } catch {
            // Haptics are optional and unavailable on some touch browsers.
          }
        }
        showSelection(selectionRangeFromDrag(
          session.anchorMin,
          session.anchorMin,
          true,
          settings.dayPlanDefaultMinutes,
        ));
      }, TOUCH_SELECTION_HOLD_MS);
      touchSelect = session;
    }, { passive: true });
    grid.addEventListener('touchmove', (event) => {
      if (!touchSelect) return;
      const touch = findTouch(event.touches, touchSelect.identifier);
      if (!touch) return;
      if (!touchSelect.active) {
        const moved = Math.hypot(touch.clientX - touchSelect.startX, touch.clientY - touchSelect.startY);
        if (moved > TOUCH_SELECTION_MOVE_TOLERANCE) cancelTouchSelect();
        return;
      }
      event.preventDefault();
      touchSelect.currentY = touch.clientY;
      showSelection(selectionRangeFromDrag(
        touchSelect.anchorMin,
        this.minutesAtClientY(grid, touch.clientY),
        true,
        settings.dayPlanDefaultMinutes,
      ));
    }, { passive: false });
    const finishTouchSelect = (event: TouchEvent): void => {
      if (!touchSelect) return;
      const session = touchSelect;
      const touch = findTouch(event.changedTouches, session.identifier);
      if (!touch) return;
      const wasActive = session.active;
      window.clearTimeout(session.timer);
      touchSelect = null;
      if (!wasActive) return;
      event.preventDefault();
      hideSelection();
      suppressClick = true;
      window.setTimeout(() => {
        suppressClick = false;
      }, 250);
      const range = selectionRangeFromDrag(
        session.anchorMin,
        this.minutesAtClientY(grid, touch.clientY),
        true,
        settings.dayPlanDefaultMinutes,
      );
      this.openQuickDraft(range.startMin, range.endMin);
    };
    grid.addEventListener('touchend', finishTouchSelect, { passive: false });
    grid.addEventListener('touchcancel', () => cancelTouchSelect(), { passive: true });

    grid.addEventListener('click', (event) => {
      if (suppressClick) return;
      if (closestInEvent(event, '.pl-day-block, .pl-day-quick, .pl-day-drop-line, button, input, textarea, select')) return;
      const anchor = clampAnchor(this.minutesAtClientY(grid, event.clientY));
      const range = selectionRangeFromDrag(anchor, anchor, false, settings.dayPlanDefaultMinutes);
      this.openQuickDraft(range.startMin, range.endMin);
    });
    grid.addEventListener('dragover', (event) => {
      if (!this.drag) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      this.showDropLine(grid, this.minutesAtClientY(grid, event.clientY), this.drag);
    });
    grid.addEventListener('dragleave', (event) => {
      const related = event.relatedTarget;
      if (related instanceof Node && grid.contains(related)) return;
      this.hideDropLine();
    });
    grid.addEventListener('drop', (event) => {
      const drag = this.drag;
      if (!drag) return;
      event.preventDefault();
      this.hideDropLine();
      this.drag = null;
      const task = tasks.find((item) => item.id === drag.taskId);
      if (!task) return;
      const dropMin = this.minutesAtClientY(grid, event.clientY);
      let target: { start: string; end: string } | null = null;
      if (drag.mode === 'move') {
        const current = resolveTaskTime(task, settings.dayPlanDefaultMinutes);
        if (!current) return;
        target = moveTimeTarget(
          current.startMin,
          current.endMin,
          dropMin - drag.offsetMin - current.startMin,
        );
      } else {
        target = placeTimeTarget(dropMin, drag.durationMin);
      }
      if (target) void this.plugin.setTaskTime(task, target.start, target.end);
    });

    if (this.quickDraft) {
      this.renderQuickCreate(grid, gridHeight);
    }

    this.updateNowLine();
    this.applyPendingScroll(schedule, generation);
  }

  private openQuickDraft(startMin: number, endMin: number, title = ''): void {
    this.quickDraft = { startMin, endMin, title };
    this.attachQuickOutsideListener();
    this.render();
  }

  private clearQuickDraft(rerender: boolean): void {
    this.quickDraft = null;
    this.quickBarEl?.remove();
    this.quickBarEl = null;
    this.removeQuickOutsideListener();
    if (rerender) this.render();
  }

  private attachQuickOutsideListener(): void {
    if (this.quickOutsideHandler) return;
    const doc = this.contentEl.doc;
    this.quickOutsideHandler = (event: PointerEvent) => {
      if (!this.quickDraft) return;
      if (this.quickBarEl && event.target && this.quickBarEl.contains(event.target as Node)) return;
      this.clearQuickDraft(false);
    };
    doc.addEventListener('pointerdown', this.quickOutsideHandler, true);
  }

  private removeQuickOutsideListener(): void {
    if (!this.quickOutsideHandler) return;
    this.contentEl.doc.removeEventListener('pointerdown', this.quickOutsideHandler, true);
    this.quickOutsideHandler = null;
  }

  private renderQuickCreate(grid: HTMLElement, gridHeight: number): void {
    const draft = this.quickDraft;
    if (!draft) return;
    const bar = grid.createDiv({
      cls: 'pl-day-quick',
      attr: {
        role: 'group',
        'aria-label': t('快速新建任务', 'Quick create task'),
      },
    });
    this.quickBarEl = bar;
    const top = ((draft.startMin - this.windowStartMin) / 60) * HOUR_HEIGHT;
    bar.style.top = `${top}px`;

    const head = bar.createDiv({ cls: 'pl-day-quick-head' });
    head.createSpan({
      cls: 'pl-day-quick-range',
      text: `${minutesToTime(draft.startMin)}–${minutesToTime(draft.endMin)}`,
    });
    head.createSpan({
      cls: 'pl-day-quick-duration',
      text: formatDurationLabel(draft.endMin - draft.startMin),
    });
    const actions = head.createDiv({ cls: 'pl-day-quick-actions' });
    createIconButton(
      actions,
      'pencil',
      t('调整时间 / 完整编辑', 'Adjust time / full editor'),
      () => this.openQuickDraftModal(),
      'pl-day-quick-btn',
    );
    createIconButton(
      actions,
      'x',
      t('取消（Esc）', 'Cancel (Esc)'),
      () => this.clearQuickDraft(true),
      'pl-day-quick-btn',
    );

    const row = bar.createDiv({ cls: 'pl-day-quick-row' });
    const input = row.createEl('input', {
      cls: 'pl-day-quick-input',
      attr: {
        type: 'text',
        placeholder: t('任务名称，回车创建…', 'Task name, Enter to create…'),
        'aria-label': t('任务名称', 'Task title'),
        autocomplete: 'off',
        spellcheck: 'false',
      },
    });
    input.value = draft.title;
    input.addEventListener('input', () => {
      if (this.quickDraft) this.quickDraft.title = input.value;
    });
    input.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        this.submitQuickDraft(input.value);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.clearQuickDraft(true);
      }
    });
    createIconButton(
      row,
      'check',
      t('创建任务（Enter）', 'Create task (Enter)'),
      () => this.submitQuickDraft(input.value),
      'pl-day-quick-btn is-primary',
    );

    const measured = bar.offsetHeight || 84;
    const maxTop = Math.max(0, gridHeight - measured - 4);
    bar.style.top = `${Math.max(0, Math.min(top, maxTop))}px`;

    window.setTimeout(() => {
      if (!input.isConnected || !this.quickDraft || this.quickBarEl !== bar) return;
      input.focus();
      const cursor = input.value.length;
      try {
        input.setSelectionRange(cursor, cursor);
      } catch {
        // Ignore selection errors in embedded views.
      }
    }, 0);
  }

  private openQuickDraftModal(): void {
    const draft = this.quickDraft;
    if (!draft) return;
    const input = this.quickBarEl?.querySelector<HTMLInputElement>('.pl-day-quick-input');
    const title = (input?.value ?? draft.title).trim();
    const date = this.selectedDate;
    this.clearQuickDraft(false);
    this.render();
    this.plugin.openDayPlanCreateModal(date, minutesToTime(draft.startMin), {
      title,
      end: minutesToTime(draft.endMin),
    });
  }

  private submitQuickDraft(rawTitle: string): void {
    const draft = this.quickDraft;
    if (!draft) return;
    const title = rawTitle.trim();
    if (!title) {
      new Notice(t('请输入任务名称。', 'Enter a task title.'));
      this.quickBarEl?.querySelector<HTMLInputElement>('.pl-day-quick-input')?.focus();
      return;
    }
    const date = this.selectedDate;
    const start = minutesToTime(draft.startMin);
    const end = minutesToTime(draft.endMin);
    this.clearQuickDraft(false);
    this.render();
    void (async () => {
      const ok = await this.plugin.createDayPlanTask(date, title, start, end);
      if (ok) return;
      if (this.selectedDate !== date || this.quickDraft) return;
      this.quickDraft = { startMin: draft.startMin, endMin: draft.endMin, title };
      this.attachQuickOutsideListener();
      this.render();
    })();
  }

  private renderHeader(
    root: HTMLElement,
    stats: { timed: number; untimed: number; done: number },
    today: string,
    chinese: boolean,
  ): void {
    const header = root.createDiv({ cls: 'pl-day-header' });
    const nav = header.createDiv({ cls: 'pl-day-nav' });
    createIconButton(
      nav,
      'chevron-left',
      t('前一天', 'Previous day'),
      () => this.setDate(addDays(this.selectedDate, -1)),
      'pl-nav-btn pl-day-nav-btn',
    );
    const titleWrap = nav.createDiv({ cls: 'pl-day-title-wrap' });
    titleWrap.createSpan({
      cls: 'pl-day-date',
      text: formatLongDate(this.selectedDate, chinese),
    });
    if (this.selectedDate === today) {
      titleWrap.createSpan({ cls: 'pl-day-today-badge', text: t('今天', 'Today') });
    }
    createIconButton(
      nav,
      'chevron-right',
      t('后一天', 'Next day'),
      () => this.setDate(addDays(this.selectedDate, 1)),
      'pl-nav-btn pl-day-nav-btn',
    );
    const todayButton = nav.createEl('button', {
      cls: `pl-ghost-btn pl-day-today-btn ${this.selectedDate === today ? 'is-current' : ''}`.trim(),
      text: t('今天', 'Today'),
      attr: { type: 'button' },
    });
    todayButton.addEventListener('click', () => {
      if (this.selectedDate === today) {
        this.pendingScroll = 'now';
        this.savedScrollTop = 0;
        this.render();
        return;
      }
      this.setDate(today);
    });

    const meta = header.createDiv({ cls: 'pl-day-meta-row' });
    const statsText = stats.done > 0
      ? t(
        `${stats.timed} 项已排 · ${stats.untimed} 项待安排 · ${stats.done} 项完成`,
        `${stats.timed} timed · ${stats.untimed} unscheduled · ${stats.done} done`,
      )
      : t(
        `${stats.timed} 项已排 · ${stats.untimed} 项待安排`,
        `${stats.timed} timed · ${stats.untimed} unscheduled`,
      );
    meta.createSpan({ cls: 'pl-day-stats', text: statsText });
    const actions = meta.createDiv({ cls: 'pl-day-actions' });
    createIconButton(
      actions,
      'calendar-plus',
      t('新建任务', 'New task'),
      () => {
        const start = defaultStartForDate(this.selectedDate, today);
        this.plugin.openDayPlanCreateModal(this.selectedDate, start);
      },
      'pl-day-action-btn',
    );
    createIconButton(
      actions,
      'file-text',
      t('打开当日日报', 'Open daily note'),
      () => {
        void this.plugin.openDailyNote(this.selectedDate);
      },
      'pl-day-action-btn',
    );
  }

  private renderUntimed(root: HTMLElement, tasks: TaskNode[]): void {
    const section = root.createDiv({ cls: 'pl-day-untimed' });
    const head = section.createEl('button', {
      cls: 'pl-day-untimed-head',
      attr: {
        type: 'button',
        'aria-expanded': String(!this.untimedCollapsed),
        title: canUseNativeDrag()
          ? t('拖到下方时间轴安排时间', 'Drag a task onto the timeline to set its time')
          : t('点任务的时钟按钮安排时间', 'Tap the clock button on a task to set its time'),
      },
    });
    const chevron = head.createSpan({ cls: 'pl-day-untimed-chevron' });
    setIcon(chevron, this.untimedCollapsed ? 'chevron-right' : 'chevron-down');
    head.createSpan({ cls: 'pl-day-untimed-label', text: t('待安排时间', 'Unscheduled') });
    head.createSpan({ cls: 'pl-day-untimed-count', text: String(tasks.length) });
    head.addEventListener('click', () => {
      this.untimedCollapsed = !this.untimedCollapsed;
      this.render();
    });
    if (this.untimedCollapsed) return;

    const list = section.createDiv({ cls: 'pl-day-untimed-list' });
    for (const task of tasks) {
      this.renderUntimedItem(list, task);
    }
  }

  private renderUntimedItem(parent: HTMLElement, task: TaskNode): void {
    const item = parent.createDiv({
      cls: `pl-day-untimed-item ${accentClass(task.project)} ${task.checked ? 'is-done' : ''}`.trim(),
      attr: { 'data-task-id': task.id },
    });
    createCheckButton(
      item,
      task.checked,
      task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
      () => {
        void this.plugin.toggleTask(task);
      },
      'pl-check-sm',
    );
    const titleText = dayPlanTitle(task);
    const title = item.createEl('button', {
      cls: 'pl-day-untimed-title',
      text: titleText,
      attr: { type: 'button', title: titleText },
    });
    title.addEventListener('click', (event) => {
      event.stopPropagation();
      void this.plugin.openFileInMainArea(task.filePath, task.line);
    });
    const timeButton = item.createEl('button', {
      cls: 'pl-icon-btn pl-day-untimed-time',
      attr: {
        type: 'button',
        title: t('安排时间', 'Set time'),
        'aria-label': t('安排时间', 'Set time'),
      },
    });
    setIcon(timeButton, 'clock');
    timeButton.addEventListener('click', (event) => {
      event.stopPropagation();
      this.plugin.openTaskTimeModal(task, this.selectedDate);
    });
    createIconButton(
      item,
      'ellipsis',
      t('更多操作', 'More actions'),
      (event) => this.openTaskMenu(event, task),
      'pl-day-untimed-more',
    );
    item.addEventListener('contextmenu', (event) => {
      if (closestInEvent(event, 'input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      this.openTaskMenu(event, task);
    });
    if (canUseNativeDrag()) {
      item.draggable = true;
      item.addEventListener('dragstart', (event) => {
        if (closestInEvent(event, '.pl-check, .pl-day-untimed-time, .pl-day-untimed-more')) {
          event.preventDefault();
          return;
        }
        this.drag = {
          taskId: task.id,
          mode: 'place',
          durationMin: this.plugin.settings.dayPlanDefaultMinutes,
          offsetMin: 0,
        };
        event.dataTransfer?.setData('text/plain', task.id);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
        item.classList.add('is-dragging');
      });
      item.addEventListener('dragend', () => {
        item.classList.remove('is-dragging');
        this.drag = null;
        this.hideDropLine();
      });
    }
  }

  private renderGridLines(
    grid: HTMLElement,
    windowStartMin: number,
    windowEndMin: number,
    gridHeight: number,
  ): void {
    const firstHour = Math.ceil(windowStartMin / 60);
    const lastHour = Math.floor(windowEndMin / 60);
    for (let hour = firstHour; hour <= lastHour && hour < 24; hour += 1) {
      const top = ((hour * 60 - windowStartMin) / 60) * HOUR_HEIGHT;
      const label = grid.createSpan({ cls: 'pl-day-hour-label', text: minutesToTime(hour * 60) });
      label.style.top = `${top}px`;
      const line = grid.createDiv({ cls: 'pl-day-hour-line' });
      line.style.top = `${top}px`;
      const halfTop = top + HOUR_HEIGHT / 2;
      if (halfTop < gridHeight) {
        const half = grid.createDiv({ cls: 'pl-day-half-line' });
        half.style.top = `${halfTop}px`;
      }
    }
    if (windowEndMin % 60 === 0) {
      const endLine = grid.createDiv({ cls: 'pl-day-end-line' });
      endLine.style.top = `${gridHeight}px`;
    }
  }

  private renderBlock(
    grid: HTMLElement,
    block: DayPlanBlock,
    windowStartMin: number,
  ): void {
    const task = block.task;
    const duration = block.endMin - block.startMin;
    const top = ((block.startMin - windowStartMin) / 60) * HOUR_HEIGHT;
    const rawHeight = (duration / 60) * HOUR_HEIGHT;
    const height = Math.max(MIN_BLOCK_HEIGHT, rawHeight);
    const lanes = Math.max(1, block.lanes);
    const laneWidth = 1 / lanes;
    const available = `100% - ${GUTTER_WIDTH + 8}px`;

    const el = grid.createDiv({
      cls: `pl-day-block ${accentClass(task.project)} ${task.checked ? 'is-done' : ''} ${height <= 36 ? 'is-compact' : ''}`.trim(),
      attr: { 'data-task-id': task.id },
    });
    el.style.top = `${top}px`;
    el.style.height = `${height}px`;
    el.style.left = `calc(${GUTTER_WIDTH}px + (${available}) * ${block.lane * laneWidth})`;
    el.style.width = `calc((${available}) * ${laneWidth} - 4px)`;

    const head = el.createDiv({ cls: 'pl-day-block-head' });
    createCheckButton(
      head,
      task.checked,
      task.checked ? t('标记为未完成', 'Mark incomplete') : t('标记为完成', 'Mark complete'),
      () => {
        void this.plugin.toggleTask(task);
      },
      'pl-check-sm pl-day-block-check',
    );
    const titleText = dayPlanTitle(task);
    const title = head.createEl('button', {
      cls: 'pl-day-block-title',
      text: titleText,
      attr: { type: 'button', title: titleText },
    });
    title.addEventListener('click', (event) => {
      event.stopPropagation();
      void this.plugin.openFileInMainArea(task.filePath, task.line);
    });
    createIconButton(
      head,
      'ellipsis',
      t('更多操作', 'More actions'),
      (event) => this.openTaskMenu(event, task),
      'pl-day-block-more',
    );

    const meta = el.createDiv({ cls: 'pl-day-block-meta' });
    meta.createSpan({
      cls: 'pl-day-block-time',
      text: `${minutesToTime(block.startMin)}–${minutesToTime(block.endMin)}`,
    });
    if (task.source !== 'daily') {
      meta.createSpan({ cls: 'pl-day-block-project', text: task.project });
    }

    el.addEventListener('click', (event) => {
      if (closestInEvent(event, 'button')) return;
      this.plugin.openTaskTimeModal(task, this.selectedDate);
    });
    el.addEventListener('contextmenu', (event) => {
      if (closestInEvent(event, 'input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      this.openTaskMenu(event, task);
    });

    if (!canUseNativeDrag()) return;

    el.draggable = true;
    el.addEventListener('dragstart', (event) => {
      if (closestInEvent(event, '.pl-day-block-check, .pl-day-block-more, .pl-day-resize')) {
        event.preventDefault();
        return;
      }
      const rect = el.getBoundingClientRect();
      const offsetPx = Math.max(0, event.clientY - rect.top);
      this.drag = {
        taskId: task.id,
        mode: 'move',
        durationMin: duration,
        offsetMin: (offsetPx / HOUR_HEIGHT) * 60,
      };
      event.dataTransfer?.setData('text/plain', task.id);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
      el.classList.add('is-dragging');
    });
    el.addEventListener('dragend', () => {
      el.classList.remove('is-dragging');
      this.drag = null;
      this.hideDropLine();
    });

    const resizeHandle = el.createDiv({
      cls: 'pl-day-resize',
      attr: {
        title: t('拖动调整结束时间', 'Drag to change the end time'),
      },
    });
    resizeHandle.addEventListener('mousedown', (event) => {
      this.startResize(event, el, block);
    });
    resizeHandle.addEventListener('click', (event) => {
      event.stopPropagation();
    });
  }

  private startResize(event: MouseEvent, blockEl: HTMLElement, block: DayPlanBlock): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startY = event.clientY;
    const originalEnd = block.endMin;
    const originalLabel = minutesToTime(originalEnd);
    const timeEl = blockEl.querySelector<HTMLElement>('.pl-day-block-time');
    const doc = blockEl.doc;
    const win = blockEl.win;
    let target: { start: string; end: string } | null = null;

    const onMove = (moveEvent: MouseEvent): void => {
      const deltaMin = ((moveEvent.clientY - startY) / HOUR_HEIGHT) * 60;
      target = resizeTimeTarget(block.startMin, originalEnd, deltaMin);
      const endMinutes = timeToMinutes(target.end) ?? originalEnd;
      const height = Math.max(MIN_BLOCK_HEIGHT, ((endMinutes - block.startMin) / 60) * HOUR_HEIGHT);
      blockEl.style.height = `${height}px`;
      blockEl.classList.add('is-resizing');
      if (timeEl) timeEl.textContent = `${minutesToTime(block.startMin)}–${target.end}`;
    };
    const onUp = (): void => {
      doc.removeEventListener('mousemove', onMove);
      doc.removeEventListener('mouseup', onUp);
      blockEl.classList.remove('is-resizing');
      if (!target || target.end === originalLabel) {
        this.render();
        return;
      }
      void this.plugin.setTaskTime(block.task, target.start, target.end);
    };
    doc.addEventListener('mousemove', onMove);
    doc.addEventListener('mouseup', onUp);
    win.getSelection()?.removeAllRanges();
  }

  private minutesAtClientY(grid: HTMLElement, clientY: number): number {
    const rect = grid.getBoundingClientRect();
    const y = clientY - rect.top;
    const minutes = this.windowStartMin + (y / HOUR_HEIGHT) * 60;
    return Math.max(0, Math.min(1440, minutes));
  }

  private showDropLine(grid: HTMLElement, dropMinutes: number, drag: DayDragPayload): void {
    const line = this.dropLineEl;
    if (!line) return;
    let startMin: number;
    if (drag.mode === 'move') {
      startMin = snapMinutes(dropMinutes - drag.offsetMin);
    } else {
      startMin = snapMinutes(dropMinutes);
    }
    startMin = clampMinutes(startMin, 0, 1439);
    const top = ((startMin - this.windowStartMin) / 60) * HOUR_HEIGHT;
    const clampedTop = Math.max(0, Math.min(grid.clientHeight, top));
    line.style.top = `${clampedTop}px`;
    const label = line.querySelector<HTMLElement>('.pl-day-drop-label');
    if (label) label.textContent = minutesToTime(startMin);
    line.classList.remove('is-hidden');
  }

  private hideDropLine(): void {
    this.dropLineEl?.classList.add('is-hidden');
  }

  private updateNowLine(): void {
    const line = this.nowLineEl;
    if (!line) return;
    if (this.selectedDate !== todayIso()) {
      line.classList.add('is-hidden');
      return;
    }
    const now = new Date();
    const minutes = now.getHours() * 60 + now.getMinutes();
    if (minutes < this.windowStartMin || minutes > this.windowEndMin) {
      line.classList.add('is-hidden');
      return;
    }
    const top = ((minutes - this.windowStartMin) / 60) * HOUR_HEIGHT;
    line.style.top = `${top}px`;
    const label = line.querySelector<HTMLElement>('.pl-day-now-label');
    if (label) {
      label.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    }
    line.classList.remove('is-hidden');
  }

  private applyPendingScroll(
    scroller: HTMLElement,
    generation: number,
  ): void {
    scroller.addEventListener('scroll', () => {
      if (generation !== this.renderGeneration || !scroller.isConnected) return;
      this.savedScrollTop = scroller.scrollTop;
    }, { passive: true });
    this.scrollToInitialPosition(scroller);
  }

  private tryApplyPendingScroll(): void {
    if (this.pendingScroll === null) return;
    const scroller = this.rootEl?.querySelector<HTMLElement>('.pl-day-schedule');
    if (!scroller) return;
    this.scrollToInitialPosition(scroller);
  }

  private scrollToInitialPosition(scroller: HTMLElement): boolean {
    if (!scroller.isConnected) return false;
    if (scroller.clientHeight <= 0 || scroller.scrollHeight <= 1) return false;
    const pending = this.pendingScroll;
    if (pending === null) {
      scroller.scrollTop = this.savedScrollTop;
      return true;
    }
    let top = this.savedScrollTop;
    if (pending === 'now' && this.selectedDate === todayIso()) {
      const now = new Date();
      const minutes = now.getHours() * 60 + now.getMinutes();
      top = ((minutes - this.windowStartMin) / 60) * HOUR_HEIGHT - scroller.clientHeight * 0.38;
    } else if (pending === 'first') {
      if (this.firstBlockStartMin !== null) {
        top = ((this.firstBlockStartMin - this.windowStartMin) / 60) * HOUR_HEIGHT - 28;
      } else if (this.windowStartMin < 8 * 60 && this.windowEndMin > 8 * 60) {
        top = ((8 * 60 - this.windowStartMin) / 60) * HOUR_HEIGHT;
      } else {
        top = 0;
      }
    }
    const target = Math.max(0, top);
    scroller.scrollTop = target;
    const appliedTop = scroller.scrollTop;
    if (target > 0 && appliedTop === 0 && scroller.scrollHeight <= scroller.clientHeight + 1) {
      return false;
    }
    this.pendingScroll = null;
    this.savedScrollTop = appliedTop;
    return true;
  }

  private openTaskMenu(event: MouseEvent, task: TaskNode): void {
    const menu = new Menu();
    menu.addItem((item) => {
      item
        .setTitle(t('调整时间…', 'Adjust time…'))
        .setIcon('clock')
        .onClick(() => {
          this.plugin.openTaskTimeModal(task, this.selectedDate);
        });
    });
    if (task.timeStart) {
      menu.addItem((item) => {
        item
          .setTitle(t('清除时间', 'Clear time'))
          .setIcon('x')
          .onClick(() => {
            void this.plugin.setTaskTime(task, null, null);
          });
      });
    }
    menu.addItem((item) => {
      item
        .setTitle(t('在笔记中打开', 'Open in note'))
        .setIcon('file-text')
        .onClick(() => {
          void this.plugin.openFileInMainArea(task.filePath, task.line);
        });
    });
    menu.addSeparator();
    menu.addItem((item) => {
      item
        .setTitle(
          task.checked
            ? t('标记为未完成', 'Mark incomplete')
            : t('标记为完成', 'Mark complete'),
        )
        .setIcon(task.checked ? 'square' : 'check')
        .onClick(() => {
          void this.plugin.toggleTask(task);
        });
    });
    menu.addSeparator();
    menu.addItem((item) => {
      item
        .setTitle(t('删除任务…', 'Delete task…'))
        .setIcon('trash-2')
        .setWarning(true)
        .onClick(() => {
          this.plugin.confirmDeleteTask(task);
        });
    });
    menu.showAtMouseEvent(event);
  }
}
