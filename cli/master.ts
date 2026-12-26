// Bring a finished video to the loudness that YouTube plays at (-14 LUFS). The picture is copied, not re-encoded.
//
//   npm run master -- <video.mp4> [output.mp4]        default output: <video>-mastered.mp4
import path from 'node:path';
import { masterVideo } from '../server/loudness';
import { help, main } from './shared';

const [input, output] = process.argv.slice(2);
if (!input) help(import.meta.url, 2);

main(async () => {
  const out = output ?? path.join(path.dirname(input), `${path.basename(input, path.extname(input))}-mastered.mp4`);
  const { before, after } = await masterVideo(input, out);
  console.log(`✓ ${out}: ${before.input_i} → ${after.input_i} LUFS, true peak ${after.input_tp} dBTP`);
});
