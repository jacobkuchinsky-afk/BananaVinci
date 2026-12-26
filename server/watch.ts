// File watching with the settings every watcher here needs.
import chokidar, { type WatchOptions, type FSWatcher } from 'chokidar';

/**
 * Watch files, waiting until a write has finished before reporting it. A watch error (on Windows, EBUSY on a locked
 * file) is logged: without a handler it would take the server down.
 */
export function watchFiles(paths: string | string[], label: string, opts: WatchOptions = {}): FSWatcher {
  return chokidar
    .watch(paths, { ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 40 }, ...opts })
    .on('error', (e) => console.warn(`[${label} watcher]`, (e as Error).message));
}
