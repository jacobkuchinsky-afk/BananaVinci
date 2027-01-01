// Programs that start MCP servers often pass on only a few environment variables. This fills in what the editor, the
// browser, ffmpeg and Python need, so that it works the same as in a terminal.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

export function repairEnvironment(env = process.env) {
  if (process.platform !== 'win32') {
    env.PATH ||= '/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin';
    return;
  }
  const home = os.homedir();
  const drive = path.parse(home).root.replace(/\\$/, '');
  env.SystemRoot ||= path.join(`${drive}\\`, 'Windows');
  env.USERPROFILE ||= home;
  env.APPDATA ||= path.join(home, 'AppData', 'Roaming');
  env.LOCALAPPDATA ||= path.join(home, 'AppData', 'Local');
  env.TEMP ||= path.join(env.LOCALAPPDATA, 'Temp');
  env.TMP ||= env.TEMP;
  env.ProgramFiles ||= `${drive}\\Program Files`; // where the browser is looked for
  env['ProgramFiles(x86)'] ||= `${drive}\\Program Files (x86)`;
  env.ComSpec ||= path.join(env.SystemRoot, 'System32', 'cmd.exe');
  env.PATHEXT ||= '.COM;.EXE;.BAT;.CMD';
  if (!env.PATH) env.PATH = [pathFrom(env, 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'), pathFrom(env, 'HKCU\\Environment')].filter(Boolean).join(';');

  // Nodist's node on the PATH stops with exit code 40 without these two. We run the real one behind it, but the programs we
  // start may call `node`.
  const nodist = /^(.*[\\/]nodist)[\\/]v-x64[\\/]/i.exec(process.execPath)?.[1];
  if (nodist && !env.NODIST_PREFIX) Object.assign(env, { NODIST_PREFIX: nodist, NODIST_X64: '1' });
}

/** The PATH that Windows keeps in the registry. */
function pathFrom(env, key) {
  try {
    const answer = execFileSync(path.join(env.SystemRoot, 'System32', 'reg.exe'), ['query', key, '/v', 'Path'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const value = /REG_(?:EXPAND_)?SZ\s+(.*)/.exec(answer)?.[1].trim() ?? '';
    return value.replace(/%([^%]+)%/g, (whole, name) => env[name] ?? whole);
  } catch {
    return '';
  }
}
