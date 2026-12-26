// Make a voice recording clearer: less rumble, even volume, more presence, less "s".
//
//   npm run voice -- <input> <output.wav> [--preset pro|natural|punchy] [--lufs -18]
//
// Recordings made in the editor already go through the "pro" preset. Use this for audio you recorded elsewhere.
import { parseArgs } from 'node:util';
import { VOICE_PRESETS, cleanVoice, type VoicePreset } from '../server/loudness';
import { measureLoudness } from '../server/ffmpeg';
import { help, main } from './shared';

const { values: opts, positionals } = parseArgs({
  args: process.argv.slice(2).flatMap((a, i, all) => (all[i - 1] === '--lufs' ? [] : a === '--lufs' ? [`--lufs=${all[i + 1]}`] : [a])), // "--lufs -18": a value may start with "-"
  allowPositionals: true,
  options: { preset: { type: 'string', default: 'pro' }, lufs: { type: 'string', default: '-18' } },
});
const [input, output] = positionals;
if (!input || !output) help(import.meta.url, 2);

main(async () => {
  const preset = opts.preset as VoicePreset;
  if (!VOICE_PRESETS.includes(preset)) throw new Error(`--preset must be one of ${VOICE_PRESETS.join(', ')}`);
  const before = await measureLoudness(input);
  await cleanVoice(input, output, preset, Number(opts.lufs));
  const after = await measureLoudness(output);
  console.log(`✓ ${output}: ${before.input_i} → ${after.input_i} LUFS, true peak ${after.input_tp} dBTP (${preset})`);
});
