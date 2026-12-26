// Install the optional Python tools (speech-to-text and background removal) into .venv/. Nothing outside this folder changes.
//
//   npm run setup:python
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { APP_DIR } from '../server/paths';
import { VENV_PYTHON } from '../server/python';
import { main } from './shared';

const run = (command: string, args: string[]) => spawnSync(command, args, { cwd: APP_DIR, stdio: 'inherit' }).status === 0;

/** The first Python on this computer that is new enough. */
function findPython(): string[] {
  const candidates = process.platform === 'win32' ? [['py', '-3'], ['python']] : [['python3'], ['python']];
  const version = 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)';
  const found = candidates.find(([command, ...args]) => spawnSync(command, [...args, '-c', version]).status === 0);
  if (!found) throw new Error('Python 3.10 or newer was not found. Install it from https://www.python.org/downloads/ and run this again.');
  return found;
}

main(() => {
  if (!fs.existsSync(VENV_PYTHON)) {
    const [command, ...args] = findPython();
    console.log('Creating .venv/ ...');
    if (!run(command, [...args, '-m', 'venv', '.venv'])) throw new Error('could not create .venv (on Debian and Ubuntu: sudo apt install python3-venv)');
  }
  console.log('Installing the packages in python/requirements.txt ...');
  if (!run(VENV_PYTHON, ['-m', 'pip', 'install', '--upgrade', '-r', path.join('python', 'requirements.txt')])) throw new Error('pip could not install the packages (see the messages above)');
  console.log('\n✓ Done. Restart BananaVinci to use speech-to-text and background removal.\n  Each downloads its model the first time you use it.');
});
