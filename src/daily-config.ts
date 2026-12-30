import type { App } from 'obsidian';
import { normalizeFolderPath } from './paths.ts';
import type { TaskLoomSettings } from './types.ts';

export interface DailyNotesConfig {
  folder: string;
  format: string;
  template: string;
}

interface DailyNotesInstance {
  options?: {
    folder?: string;
    format?: string;
    template?: string;
  };
}

interface AppWithInternalPlugins {
  internalPlugins?: {
    plugins?: Record<string, { instance?: DailyNotesInstance } | undefined>;
  };
}

export function getCoreDailyNotesConfig(app: App): DailyNotesConfig {
  const internal = (app as unknown as AppWithInternalPlugins).internalPlugins;
  const options = internal?.plugins?.['daily-notes']?.instance?.options;
  return {
    folder: normalizeFolderPath(options?.folder ?? ''),
    format: typeof options?.format === 'string' && options.format.trim()
      ? options.format.trim()
      : 'YYYY-MM-DD',
    template: typeof options?.template === 'string' ? options.template.trim() : '',
  };
}

export function resolveDailyNotesConfig(
  app: App,
  settings: Pick<TaskLoomSettings, 'dailyNotesFolder'>,
): DailyNotesConfig {
  const core = getCoreDailyNotesConfig(app);
  const configured = normalizeFolderPath(settings.dailyNotesFolder);
  return { ...core, folder: configured || core.folder };
}

export function dailyNotePathFor(folder: string, dateIso: string): string {
  return folder ? `${folder}/${dateIso}.md` : `${dateIso}.md`;
}
