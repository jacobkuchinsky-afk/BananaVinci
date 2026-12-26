// Making recordings and finished videos sound right: the voice chain every take goes through, and mastering.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ffmpeg, measureLoudness, type Loudness } from './ffmpeg';

// Order matters: clean up, even out phrases, compress (then catch peaks), brighten, and only then de-ess, because every
// brightening step brings up the harsh "s". The limiter comes last so the loudness pass can stay linear.
const CLEAN_UP = ['highpass=f=70:poles=2', 'equalizer=f=380:t=q:w=1.2:g=-2'];
const LEVEL_PHRASES = 'dynaudnorm=f=200:g=25:p=0.7:m=3';
const CATCH_PEAKS = 'acompressor=threshold=-8dB:ratio=6:attack=1:release=40:detection=peak';
const WARMTH = 'lowshelf=f=140:t=q:w=0.7:g=3';
const AIR = 'highshelf=f=10000:t=q:w=0.7:g=2';
const LIMIT = 'alimiter=limit=-2dB:attack=2:release=50:level=disabled';

const VOICE_CHAINS = {
  /** Levelled, warm and present. The exciter rebuilds the highs that microphones and noise suppression take away. */
  pro: [
    ...CLEAN_UP,
    LEVEL_PHRASES,
    'acompressor=threshold=-20dB:ratio=2.5:attack=10:release=120:knee=4:detection=rms:makeup=2',
    CATCH_PEAKS,
    WARMTH,
    'equalizer=f=3200:t=q:w=0.9:g=3',
    'aexciter=amount=1:drive=5:blend=0:freq=5000:ceil=16000',
    AIR,
    'deesser=i=0.35:m=0.5:f=0.5',
    LIMIT,
  ],
  /** Gentler: no levelling, no exciter. */
  natural: [
    ...CLEAN_UP,
    'acompressor=threshold=-20dB:ratio=2:attack=10:release=120:knee=4:detection=rms:makeup=2',
    CATCH_PEAKS,
    WARMTH,
    'equalizer=f=3200:t=q:w=0.9:g=2',
    AIR,
    'deesser=i=0.35:m=0.5:f=0.5',
    LIMIT,
  ],
  /** Louder and closer, with some heavily compressed voice mixed in underneath. */
  punchy: [
    ...CLEAN_UP,
    LEVEL_PHRASES,
    'acompressor=threshold=-30dB:ratio=8:attack=1:release=60:knee=2:makeup=4:mix=0.35',
    CATCH_PEAKS,
    WARMTH,
    'equalizer=f=3200:t=q:w=0.9:g=4',
    'aexciter=amount=1.8:drive=5:blend=0:freq=5000:ceil=16000',
    AIR,
    'deesser=i=0.4:m=0.5:f=0.5',
    LIMIT,
  ],
};
export type VoicePreset = keyof typeof VOICE_CHAINS;
export const VOICE_PRESETS = Object.keys(VOICE_CHAINS) as VoicePreset[];

/** The second pass of ffmpeg's loudnorm: with the measurements it changes the volume once instead of riding it. */
const normalize = (m: Loudness, lufs: number, truePeak: number) =>
  `loudnorm=I=${lufs}:TP=${truePeak}:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}` +
  `:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;

/** Turn a raw voice recording into a clear one (48 kHz mono WAV). -18 LUFS leaves room for music and effects. */
export async function cleanVoice(input: string, output: string, preset: VoicePreset = 'pro', lufs = -18): Promise<void> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bananavinci-voice-'));
  try {
    const shaped = path.join(tmp, 'shaped.wav');
    await ffmpeg(['-i', input, '-vn', '-ac', '1', '-ar', '48000', '-af', VOICE_CHAINS[preset].join(','), '-ar', '48000', shaped]);
    const m = await measureLoudness(shaped);
    if (!Number.isFinite(Number(m.input_i))) throw new Error('the recording is silent');
    await ffmpeg(['-i', shaped, '-af', normalize(m, lufs, -1.5), '-ar', '48000', output]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Bring a finished video to streaming loudness (YouTube plays at about -14 LUFS). The picture is copied untouched. */
export async function masterVideo(input: string, output: string, lufs = -14): Promise<{ before: Loudness; after: Loudness }> {
  const before = await measureLoudness(input);
  // loudnorm alone doesn't hold the peak ceiling, so a limiter follows. It runs at 192 kHz to catch the peaks that fall
  // between two samples.
  const filter = `${normalize(before, lufs, -1)},aresample=192000,alimiter=limit=0.84:attack=1:release=50:level=disabled,aresample=48000`;
  await ffmpeg(['-i', input, '-map', '0', '-c:v', 'copy', '-af', filter, '-ar', '48000', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', output]);
  return { before, after: await measureLoudness(output) };
}
