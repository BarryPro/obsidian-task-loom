import { isBoardBucket } from '../board.ts';
import { isValidIsoDate } from '../dates.ts';
import { isQuadrantId } from '../quadrant.ts';
import type { QuadrantId } from '../quadrant.ts';
import type { BoardBucket } from '../types.ts';

export const TOUCH_LONG_PRESS_MS = 420;
export const TOUCH_MOVE_TOLERANCE = 10;
export const TOUCH_DROP_THRESHOLD = 6;
const CLICK_SUPPRESS_MS = 350;
const AUTO_SCROLL_EDGE = 44;
const AUTO_SCROLL_STEP = 12;

const INTERACTIVE_SELECTOR = [
  '.pl-check',
  '.pl-icon-btn',
  '.pl-date-chip',
  '.pl-schedule-btn',
  '.pl-card-more',
  '.pl-chip-more',
  '.pl-row-schedule',
  '.pl-backlog-collapse',
  '.pl-nav-btn',
  'a[href]',
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
].join(', ');

export function normalizeTouchDragSetting(value: unknown): boolean {
  return value !== false;
}

export function isDroppableBoardBucket(
  value: string | undefined | null,
): value is BoardBucket {
  return typeof value === 'string' && isBoardBucket(value) && value !== 'overdue';
}

export interface TouchDragOptions {
  title: string;
  hint: string;
  dateHint(iso: string): string;
  bucketHint(bucket: BoardBucket): string;
  onDropDate(iso: string): void;
  onDropBucket(bucket: BoardBucket): void;
  onDropQuadrant?(quadrant: QuadrantId): void;
  quadrantHint?(quadrant: QuadrantId): string;
}

type DropTarget =
  | { kind: 'date'; iso: string; element: HTMLElement }
  | { kind: 'bucket'; bucket: BoardBucket; element: HTMLElement }
  | { kind: 'quadrant'; quadrant: QuadrantId; element: HTMLElement };

interface DragSession {
  element: HTMLElement;
  doc: Document;
  win: Window;
  options: TouchDragOptions;
  touchId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  activationX: number;
  activationY: number;
  timer: number | null;
  active: boolean;
  canDrop: boolean;
  ghost: HTMLElement | null;
  ghostHint: HTMLElement | null;
  dropTarget: DropTarget | null;
  scrollFrame: number | null;
  cleanupListeners: (() => void) | null;
}

let currentSession: DragSession | null = null;

export function isTouchDragActive(): boolean {
  return currentSession !== null && (currentSession.active || currentSession.timer !== null);
}

export function attachTouchLongPressDrag(
  element: HTMLElement,
  options: TouchDragOptions,
): void {
  element.classList.add('pl-touch-draggable');
  element.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (!touch) return;
    const target = event.target;
    if (target instanceof Element && target.closest(INTERACTIVE_SELECTOR)) return;
    if (currentSession) cleanupSession(currentSession, false);
    startSession(element, options, touch);
  }, { passive: true });
}

function startSession(
  element: HTMLElement,
  options: TouchDragOptions,
  touch: Touch,
): void {
  const doc = element.doc;
  const win = element.win;
  const session: DragSession = {
    element,
    doc,
    win,
    options,
    touchId: touch.identifier,
    startX: touch.clientX,
    startY: touch.clientY,
    lastX: touch.clientX,
    lastY: touch.clientY,
    activationX: touch.clientX,
    activationY: touch.clientY,
    timer: null,
    active: false,
    canDrop: false,
    ghost: null,
    ghostHint: null,
    dropTarget: null,
    scrollFrame: null,
    cleanupListeners: null,
  };
  currentSession = session;

  const onMove = (event: TouchEvent): void => handleTouchMove(session, event);
  const onEnd = (event: TouchEvent): void => handleTouchEnd(session, event, false);
  const onCancel = (event: TouchEvent): void => handleTouchEnd(session, event, true);
  const onContextMenu = (event: Event): void => {
    if (session.active || session.timer !== null) event.preventDefault();
  };

  doc.addEventListener('touchmove', onMove, { passive: false });
  doc.addEventListener('touchend', onEnd, { passive: false });
  doc.addEventListener('touchcancel', onCancel, { passive: false });
  doc.addEventListener('contextmenu', onContextMenu, true);
  session.cleanupListeners = () => {
    doc.removeEventListener('touchmove', onMove);
    doc.removeEventListener('touchend', onEnd);
    doc.removeEventListener('touchcancel', onCancel);
    doc.removeEventListener('contextmenu', onContextMenu, true);
  };
  session.timer = win.setTimeout(() => activateSession(session), TOUCH_LONG_PRESS_MS);
}

function findTouch(list: TouchList, identifier: number): Touch | null {
  for (let index = 0; index < list.length; index += 1) {
    const touch = list.item(index);
    if (touch && touch.identifier === identifier) return touch;
  }
  return null;
}

function activateSession(session: DragSession): void {
  session.timer = null;
  if (currentSession !== session) return;
  if (!session.element.isConnected) {
    cleanupSession(session, false);
    return;
  }
  session.active = true;
  session.activationX = session.lastX;
  session.activationY = session.lastY;
  session.element.classList.add('is-dragging', 'is-touch-dragging');
  if (typeof session.win.navigator.vibrate === 'function') {
    try {
      session.win.navigator.vibrate(12);
    } catch {
      // Haptics are optional and unavailable on some touch browsers.
    }
  }
  createGhost(session);
  positionGhost(session, session.lastX, session.lastY);
  session.scrollFrame = session.win.requestAnimationFrame(() => autoScrollTick(session));
}

function createGhost(session: DragSession): void {
  const ghost = session.doc.body.createDiv({
    cls: 'pl-drag-ghost',
    attr: { 'aria-hidden': 'true' },
  });
  const title = ghost.createDiv({ cls: 'pl-drag-ghost-title' });
  title.textContent = session.options.title;
  const hint = ghost.createDiv({ cls: 'pl-drag-ghost-hint' });
  hint.textContent = session.options.hint;
  session.ghost = ghost;
  session.ghostHint = hint;
}

function positionGhost(session: DragSession, x: number, y: number): void {
  const ghost = session.ghost;
  if (!ghost) return;
  const width = ghost.offsetWidth || 200;
  const height = ghost.offsetHeight || 48;
  const left = Math.max(8, Math.min(x + 12, session.win.innerWidth - width - 8));
  const top = Math.max(8, Math.min(y - height - 12, session.win.innerHeight - height - 8));
  ghost.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
}

function handleTouchMove(session: DragSession, event: TouchEvent): void {
  const touch = findTouch(event.touches, session.touchId)
    ?? findTouch(event.changedTouches, session.touchId);
  if (!touch) return;

  if (!session.active) {
    session.lastX = touch.clientX;
    session.lastY = touch.clientY;
    const dx = touch.clientX - session.startX;
    const dy = touch.clientY - session.startY;
    if (Math.hypot(dx, dy) > TOUCH_MOVE_TOLERANCE) cleanupSession(session, false);
    return;
  }

  if (event.cancelable) event.preventDefault();
  session.lastX = touch.clientX;
  session.lastY = touch.clientY;
  const dx = touch.clientX - session.activationX;
  const dy = touch.clientY - session.activationY;
  if (Math.hypot(dx, dy) >= TOUCH_DROP_THRESHOLD) session.canDrop = true;
  positionGhost(session, touch.clientX, touch.clientY);
  updateDropTarget(session, touch.clientX, touch.clientY);
}

function handleTouchEnd(
  session: DragSession,
  event: TouchEvent,
  cancelled: boolean,
): void {
  const touch = findTouch(event.changedTouches, session.touchId);
  if (!touch) return;

  if (!session.active) {
    cleanupSession(session, false);
    return;
  }

  if (event.cancelable) event.preventDefault();
  const finalTarget = cancelled
    ? null
    : resolveDropTarget(session.doc, touch.clientX, touch.clientY);
  const shouldDrop = !cancelled && session.canDrop && finalTarget !== null;
  const options = session.options;
  cleanupSession(session, true);

  if (!shouldDrop || !finalTarget) return;
  if (finalTarget.kind === 'date') options.onDropDate(finalTarget.iso);
  else if (finalTarget.kind === 'bucket') options.onDropBucket(finalTarget.bucket);
  else options.onDropQuadrant?.(finalTarget.quadrant);
}

function cleanupSession(session: DragSession, suppressClick: boolean): void {
  if (session.timer !== null) {
    session.win.clearTimeout(session.timer);
    session.timer = null;
  }
  if (session.scrollFrame !== null) {
    session.win.cancelAnimationFrame(session.scrollFrame);
    session.scrollFrame = null;
  }
  session.cleanupListeners?.();
  session.cleanupListeners = null;
  session.dropTarget?.element.classList.remove('is-drop-target');
  session.dropTarget = null;
  session.element.classList.remove('is-dragging', 'is-touch-dragging');
  session.ghost?.remove();
  session.ghost = null;
  session.ghostHint = null;
  session.active = false;
  if (currentSession === session) currentSession = null;
  if (suppressClick) suppressNextClick(session.doc, session.win);
}

function suppressNextClick(doc: Document, win: Window): void {
  const blocker = (event: Event): void => {
    event.preventDefault();
    event.stopPropagation();
    remove();
  };
  const timer = win.setTimeout(remove, CLICK_SUPPRESS_MS);
  function remove(): void {
    win.clearTimeout(timer);
    doc.removeEventListener('click', blocker, true);
  }
  doc.addEventListener('click', blocker, true);
}

function resolveDropTarget(doc: Document, x: number, y: number): DropTarget | null {
  const hit = doc.elementFromPoint(x, y);
  if (!hit || !hit.instanceOf(Element)) return null;

  const boardColumn = hit.closest<HTMLElement>('.pl-board-col[data-bucket]');
  if (boardColumn) {
    const bucket = boardColumn.dataset.bucket;
    if (!isDroppableBoardBucket(bucket)) return null;
    return { kind: 'bucket', bucket, element: boardColumn };
  }

  const quadrantCard = hit.closest<HTMLElement>('.pl-q-card[data-quadrant]');
  if (quadrantCard) {
    const quadrant = quadrantCard.dataset.quadrant;
    if (!isQuadrantId(quadrant)) return null;
    return { kind: 'quadrant', quadrant, element: quadrantCard };
  }

  const calendarDay = hit.closest<HTMLElement>(
    '.pl-cal-day[data-date], .pl-cal-col[data-date]',
  );
  if (calendarDay) {
    const iso = calendarDay.dataset.date;
    if (iso && isValidIsoDate(iso)) return { kind: 'date', iso, element: calendarDay };
  }

  const timelineDay = hit.closest<HTMLElement>(
    '.pl-tl-day[data-date], .pl-tl-day-head[data-date]',
  );
  if (timelineDay) {
    const iso = timelineDay.dataset.date;
    if (iso && isValidIsoDate(iso)) return { kind: 'date', iso, element: timelineDay };
  }

  return null;
}

function updateDropTarget(session: DragSession, x: number, y: number): void {
  const next = resolveDropTarget(session.doc, x, y);
  if (session.dropTarget?.element !== next?.element) {
    session.dropTarget?.element.classList.remove('is-drop-target');
    next?.element.classList.add('is-drop-target');
    session.dropTarget = next;
  }
  if (session.ghostHint) {
    if (!next) session.ghostHint.textContent = session.options.hint;
    else if (next.kind === 'date') {
      session.ghostHint.textContent = session.options.dateHint(next.iso);
    } else if (next.kind === 'bucket') {
      session.ghostHint.textContent = session.options.bucketHint(next.bucket);
    } else {
      session.ghostHint.textContent = session.options.quadrantHint?.(next.quadrant)
        ?? session.options.hint;
    }
  }
}

function autoScrollTick(session: DragSession): void {
  if (currentSession !== session || !session.active) return;
  const hit = session.doc.elementFromPoint(session.lastX, session.lastY);
  let node = hit?.instanceOf(HTMLElement) ? hit : hit?.parentElement ?? null;
  let scrolled = false;
  while (node && !node.classList.contains('pl-root')) {
    const style = getComputedStyle(node);
    const canScrollY = /(auto|scroll)/.test(style.overflowY)
      && node.scrollHeight > node.clientHeight + 2;
    const canScrollX = /(auto|scroll)/.test(style.overflowX)
      && node.scrollWidth > node.clientWidth + 2;
    if (canScrollX || canScrollY) {
      const scroller = node;
      const rect = scroller.getBoundingClientRect();
      const edge = Math.min(AUTO_SCROLL_EDGE, Math.max(24, Math.min(rect.width, rect.height) / 3));
      let dx = 0;
      let dy = 0;
      if (canScrollX) {
        if (session.lastX < rect.left + edge) {
          dx = -autoScrollSpeed(rect.left + edge - session.lastX, edge);
        } else if (session.lastX > rect.right - edge) {
          dx = autoScrollSpeed(session.lastX - (rect.right - edge), edge);
        }
        if (dx < 0 && scroller.scrollLeft <= 0) dx = 0;
        if (dx > 0 && scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 1) dx = 0;
      }
      if (canScrollY) {
        if (session.lastY < rect.top + edge) {
          dy = -autoScrollSpeed(rect.top + edge - session.lastY, edge);
        } else if (session.lastY > rect.bottom - edge) {
          dy = autoScrollSpeed(session.lastY - (rect.bottom - edge), edge);
        }
        if (dy < 0 && scroller.scrollTop <= 0) dy = 0;
        if (dy > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) dy = 0;
      }
      if (dx !== 0 || dy !== 0) {
        scroller.scrollLeft += dx;
        scroller.scrollTop += dy;
        scrolled = true;
      }
    }
    node = node.parentElement;
  }
  if (scrolled) {
    updateDropTarget(session, session.lastX, session.lastY);
  }
  session.scrollFrame = session.win.requestAnimationFrame(() => autoScrollTick(session));
}

function autoScrollSpeed(overshoot: number, edge: number): number {
  const ratio = Math.max(0, Math.min(1, overshoot / Math.max(1, edge)));
  return Math.max(2, Math.round(AUTO_SCROLL_STEP * ratio));
}
