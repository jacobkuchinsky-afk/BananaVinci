// Check that this computer has what BananaVinci needs, and say how to fix what is missing.
//
//   npm run doctor
import { ffmpegVersion } from '../server/ffmpeg';
import { PROJECTS_DIR } from '../server/paths';
import { PYTHON, pythonPackage } from '../server/python';
import { main } from './shared';

const INSTALL_FFMPEG = {
  win32: 'winget install Gyan.FFmpeg   (then open a new terminal)',
  darwin: 'brew install ffmpeg',
}[process.platform as string] ?? 'sudo apt install ffmpeg   (or your distribution\'s package manager)';

const ok = (what: string) => console.log(`✓ ${what}`);
const optional = (what: string, fix: string) => console.log(`○ ${what}\n    ${fix}`);
const missing = (what: string, fix: string) => {
  console.log(`✗ ${what}\n    ${fix}`);
  process.exitCode = 1;
};

main(async () => {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major > 22 || (major === 22 && minor >= 12) || (major === 20 && minor >= 19)) ok(`Node.js ${process.versions.node}`);
  else missing(`Node.js ${process.versions.node} is too old`, 'Install the current LTS version from https://nodejs.org');

  try {
    const version = await ffmpegVersion();
    if (version !== null && version < 5) missing(`ffmpeg ${version} is too old (version 5.1 or newer is needed)`, INSTALL_FFMPEG);
    else ok(`ffmpeg ${version ?? '(development build)'}`);
  } catch {
    missing('ffmpeg was not found. Importing and exporting need it.', INSTALL_FFMPEG);
  }

  const [whisper, rembg] = await Promise.all([pythonPackage('faster-whisper'), pythonPackage('rembg')]);
  const setup = 'Optional. To add it: npm run setup:python';
  if (whisper) ok(`Speech-to-text (faster-whisper ${whisper})`);
  else optional('Speech-to-text is not set up (transcripts, captions, a teleprompter that follows your voice)', setup);
  if (rembg) ok(`Background removal (rembg ${rembg})`);
  else optional('Background removal is not set up (cutting the subject out of an image)', setup);

  console.log(`\nProjects folder: ${PROJECTS_DIR}\nPython:          ${PYTHON}`);
});
