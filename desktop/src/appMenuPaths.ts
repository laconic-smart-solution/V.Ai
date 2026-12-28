import path from 'node:path';
import { isAppUrl } from './urls';

/** The page a window shows, as a path the app can open again. */
export function routeOf(url: string): string {
  if (!isAppUrl(url)) return '/';
  const { pathname, search } = new URL(url);
  return pathname + search;
}

/** Where a file is inside a folder, with forward slashes; null when it is not inside. */
export function pathInFolder(folder: string, file: string, paths: path.PlatformPath = path): string | null {
  const relative = paths.relative(folder, file);
  if (!relative || paths.isAbsolute(relative) || relative.split(paths.sep)[0] === '..') return null;
  return relative.split(paths.sep).join('/');
}
