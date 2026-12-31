import { ItemView, Menu, setIcon, WorkspaceLeaf } from 'obsidian';
import {
  buildDayPlan,
  countDayPlanStats,
  moveTimeTarget,
  placeTimeTarget,
  resizeTimeTarget,
  resolveTaskTime,
} from './day-plan.ts';
import type { DayPlanBlock } from './day-plan.ts';
import { addDays, formatLongDate, isValidIsoDate, todayIso } from './dates.ts';
import { isChinese, t } from './i18n.ts';
import type { TaskNode } from './types.ts';
import {
  clampMinutes,
  defaultStartForDate,
  minutesToTime,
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
const DAY_CLICK_STEP_MINUTES = 30;

interface DayDragPayload {
  taskId: string;
  mode: 'move' | 'place';
  durationMin: number;
  offsetMin: number;
}

function dayPlanTitle(task: TaskNode): string {
  const title = stripTimePrefix(task.displayText).trim();
  return title || t('（未命名任务）', '(Untitled task)');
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
  private windowStartMin = 0;
  private windowEndMin = 1440;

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
      this.selectedDate = today;
      this.pendingScroll = 'now';
    }
    host.empty();
    this.renderGeneration += 1;
    const generation = this.renderGeneration;

    const settings = this.plugin.settings;
    const tasks = this.plugin.store.getTasks();
    const layout = buildDayPlan(
      tasks,
      this.selectedDate,
      settings.dayPlanStartHour,
      settings.dayPlanEndHour,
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
          ? t('点击任意时段新建任务，或把上方任务拖到时间轴。', 'Click any time slot to create a task, or drag an untimed task here.')
          : t('点击任意时段新建任务，或点上方任务的时钟按钮安排时间。', 'Tap any time slot to create a task, or tap the clock button on a task above.'),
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

    grid.addEventListener('click', (event) => {
      if (closestInEvent(event, '.pl-day-block, .pl-day-drop-line')) return;
      const minutes = this.minutesAtClientY(grid, event.clientY);
      const startMin = clampMinutes(
        snapMinutes(minutes, DAY_CLICK_STEP_MINUTES),
        0,
        23 * 60 + 30,
      );
      this.plugin.openDayPlanCreateModal(this.selectedDate, minutesToTime(startMin));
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

    this.updateNowLine();
    this.applyPendingScroll(schedule, generation);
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
