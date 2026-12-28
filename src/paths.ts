export function normalizeFolderPath(value: string): string {
  return value
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

export function isPathInside(filePath: string, folderPath: string): boolean {
  if (!folderPath) return true;
  return filePath === folderPath || filePath.startsWith(`${folderPath}/`);
}

export function isExcludedPath(filePath: string, excludedFolders: string[]): boolean {
  if (filePath.split('/').some((segment) => segment.startsWith('.'))) return true;
  return excludedFolders.some((rawFolder) => {
    const folder = normalizeFolderPath(rawFolder);
    return folder.length > 0 && isPathInside(filePath, folder);
  });
}

export function projectOfPath(filePath: string, projectsRoot: string): string | null {
  if (!isPathInside(filePath, projectsRoot)) return null;
  const relative = projectsRoot ? filePath.slice(projectsRoot.length + 1) : filePath;
  const segments = relative.split('/');
  if (segments.length < 2) return null;
  return segments[0] ?? null;
}
