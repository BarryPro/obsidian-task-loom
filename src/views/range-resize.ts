import { resizeRangeByEdge } from '../calendar-range.ts';
import type { RangeResizeEdge } from '../calendar-range.ts';
import { diffDays, formatShortDate } from '../dates.ts';
import { t } from '../i18n.ts';

export interface RangeResizeHandleOptions {
  edge: RangeResizeEdge;
  originalStart: string;
  originalEnd: string;
  resolveDate: (clientX: number, clientY: number) => string | null;
  onPreview: (start: string, end: string) => void;
  onCleanup: () => void;
  onCommit: (start: string, end: string) => void;
  onPress?: () => void;
}

export function attachRangeResizeHandle(
  handle: HTMLElement,
  options: RangeResizeHandleOptions,
): void {
  handle.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    beginResize(event, handle, options);
  });
  handle.addEventListener('click', (event) => {
    event.stopPropagation();
  });
}

function beginResize(
  event: PointerEvent,
  handle: HTMLElement,
  options: RangeResizeHandleOptions,
): void {
  const doc = handle.ownerDocument;
  const win = doc.defaultView;
  if (!win) return;
  options.onPress?.();

  const pointerId = event.pointerId;
  let target = { start: options.originalStart, end: options.originalEnd };
  let done = false;
  let lastX = event.clientX;
  let lastY = event.clientY;
  const badge = doc.body.createDiv({ cls: 'pl-range-resize-badge' });
  const edgeLabel = options.edge === 'start' ? t('开始', 'Start') : t('结束', 'End');

  const updateBadge = (): void => {
    const edgeDate = options.edge === 'start' ? target.start : target.end;
    const days = Math.abs(diffDays(target.start, target.end)) + 1;
    const summary = target.start === target.end
      ? t('当天', 'single day')
      : t(
        `${formatShortDate(target.start)} – ${formatShortDate(target.end)} · ${days} 天`,
        `${formatShortDate(target.start)} – ${formatShortDate(target.end)} · ${days} days`,
      );
    badge.textContent = `${edgeLabel} → ${formatShortDate(edgeDate)} · ${summary}`;
    badge.style.left = `${Math.max(8, Math.min(lastX - 8, win.innerWidth - 260))}px`;
    badge.style.top = `${Math.max(8, Math.min(lastY + 16, win.innerHeight - 44))}px`;
  };

  const onMove = (moveEvent: PointerEvent): void => {
    if (moveEvent.pointerId !== pointerId) return;
    lastX = moveEvent.clientX;
    lastY = moveEvent.clientY;
    const iso = options.resolveDate(lastX, lastY);
    if (iso) {
      const next = resizeRangeByEdge(
        options.edge,
        options.originalStart,
        options.originalEnd,
        iso,
      );
      if (next.start !== target.start || next.end !== target.end) {
        target = next;
        options.onPreview(target.start, target.end);
      }
    }
    updateBadge();
    moveEvent.preventDefault();
  };

  const cleanup = (): void => {
    doc.removeEventListener('pointermove', onMove);
    doc.removeEventListener('pointerup', onUp);
    doc.removeEventListener('pointercancel', onCancel);
    doc.removeEventListener('keydown', onKeyDown, true);
    win.removeEventListener('blur', onBlur);
    try {
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    } catch {
      // Pointer capture is best-effort across embedded Obsidian views.
    }
    badge.remove();
    options.onCleanup();
  };

  const finish = (cancelled: boolean): void => {
    if (done) return;
    done = true;
    const nextStart = target.start;
    const nextEnd = target.end;
    cleanup();
    if (cancelled) return;
    if (nextStart === options.originalStart && nextEnd === options.originalEnd) return;
    options.onCommit(nextStart, nextEnd);
  };

  const onUp = (upEvent: PointerEvent): void => {
    if (upEvent.pointerId !== pointerId) return;
    finish(false);
    upEvent.preventDefault();
  };

  const onCancel = (cancelEvent: PointerEvent): void => {
    if (cancelEvent.pointerId !== pointerId) return;
    finish(true);
  };

  const onKeyDown = (keyEvent: KeyboardEvent): void => {
    if (keyEvent.key !== 'Escape' || done) return;
    keyEvent.preventDefault();
    keyEvent.stopPropagation();
    finish(true);
  };

  const onBlur = (): void => finish(true);

  try {
    handle.setPointerCapture(pointerId);
  } catch {
    // Pointer capture is best-effort across embedded Obsidian views.
  }
  doc.addEventListener('pointermove', onMove);
  doc.addEventListener('pointerup', onUp);
  doc.addEventListener('pointercancel', onCancel);
  doc.addEventListener('keydown', onKeyDown, true);
  win.addEventListener('blur', onBlur);
  options.onPreview(target.start, target.end);
  updateBadge();
}
