export type { OpenFileMode } from './types.ts';
import type { OpenFileMode } from './types.ts';

export interface OpenModifierState {
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

export function normalizeOpenFileMode(value: unknown): OpenFileMode {
  return value === 'tab' ? 'tab' : 'drawer';
}

export function hasOpenModifier(event?: OpenModifierState | null): boolean {
  if (!event) return false;
  return Boolean(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
}

export function shouldOpenInDrawer(
  mode: OpenFileMode,
  event?: OpenModifierState | null,
): boolean {
  if (mode !== 'drawer') return false;
  return !hasOpenModifier(event);
}
