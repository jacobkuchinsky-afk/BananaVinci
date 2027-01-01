// The optional Python helpers in python/ (speech-to-text and background removal).
// The editor works without them: whatever needs one reports PYTHON_SETUP_HINT when it is missing.
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { APP_DIR } from './paths';

const onWindows = process.platform === 'win32';
export const VENV_PYTHON = path.join(APP_DIR, '.venv', onWindows ? 'Scripts/python.exe' : 'bin/python');

/** BANANA_PYTHON wins, then the project's own .venv, then the system Python. */
export const PYTHON = process.env.BANANA_PYTHON || (fs.existsSync(VENV_PYTHON) ? VENV_PYTHON : onWindows ? 'python' : 'python3');
export const PYTHON_SETUP_HINT = 'run "npm run setup:python" (see the README)';

export type PythonScript = 'stt_worker.py' | 'stt_live.py' | 'remove_bg.py';

/** The installed version of a Python package, or null when it (or Python itself) is missing. */
export function pythonPackage(name: string): Promise<string | null> {
  const code = 'import importlib.metadata, sys; print(importlib.metadata.version(sys.argv[1]))';
  return new Promise((resolve) => execFile(PYTHON, ['-c', code, name], { windowsHide: true }, (e, stdout) => resolve(e ? null : stdout.trim())));
}

/** Start a helper and keep it running (its stdin stays open). */
export function startPython(script: PythonScript, args: string[] = [], env: NodeJS.ProcessEnv = {}): ChildProcessWithoutNullStreams {
  return spawn(PYTHON, [path.join(APP_DIR, 'python', script), ...args], {
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', ...env },
  });
}

/** Run a helper to the end, passing each line it prints to `onLine`. Throws with the last lines of its error output. */
export function runPython(script: PythonScript, args: string[], opts: { onLine?: (line: string) => void; env?: NodeJS.ProcessEnv; signal?: AbortSignal } = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = startPython(script, args, opts.env);
    opts.signal?.addEventListener('abort', () => child.kill(), { once: true });
    if (opts.signal?.aborted) child.kill();
    let errors = '';
    child.stderr.on('data', (d) => (errors = (errors + d).slice(-4000)));
    readline.createInterface({ input: child.stdout }).on('line', (line) => opts.onLine?.(line));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(errors.split('\n').filter((l) => l.trim()).slice(-4).join('\n') || `${script} exited with ${code}`));
    });
  });
}
