import { getLanguage } from 'obsidian';

export function isChinese(): boolean {
  try {
    return getLanguage().toLowerCase().startsWith('zh');
  } catch {
    return (navigator.language || 'en').toLowerCase().startsWith('zh');
  }
}

export function t(zh: string, en: string): string {
  return isChinese() ? zh : en;
}
