// Media import: describe a file in <project>/media for the library, converting what the browser can't play.
import fs from 'node:fs';
import path from 'node:path';
import { assetName } from '../src/format/assets';
import { CONVERTED, FONT, NATIVE } from '../src/format/mediaTypes';
import type { LibraryItem, Project } from '../src/format/schema';
import type { ImportedMedia } from '../src/shared/protocol';
import { ffmpeg, probe, type Probe } from './ffmpeg';
import { cleanVoice } from './loudness';

// Codecs Chromium plays in <video>/<audio> (HEVC needs a hardware decoder, which current Windows/macOS machines have).
const WEB_VIDEO_CODECS = ['h264', 'hevc', 'vp8', 'vp9', 'av1'];
const WEB_AUDIO_CODECS = ['aac', 'mp3', 'opus', 'vorbis', 'flac', 'pcm_s16le', 'pcm_s24le', 'pcm_s32le', 'pcm_f32le', 'pcm_u8'];
/** Audio codecs browsers play inside an MP4/MOV next to the picture (PCM there is not played). */
const MP4_AUDIO_CODECS = ['aac', 'mp3', 'opus', 'flac'];

/** VP9 with alpha. A keyframe every 8 frames, because the export jumps to every single one (see export/proxies.ts). */
const SEE_THROUGH = ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-crf', '18', '-b:v', '0', '-g', '8', '-auto-alt-ref', '0', '-cpu-used', '4', '-row-mt', '1'];

const extension = (file: string) => path.extname(file).toLowerCase();

export function kindOf(file: string): LibraryItem['kind'] | null {
  const ext = extension(file);
  for (const kind of ['image', 'audio', 'video'] as const) if (NATIVE[kind].includes(ext) || CONVERTED[kind].includes(ext)) return kind;
  return FONT.includes(ext) ? 'font' : null;
}

/** A clean file name based on `original` that isn't taken in `dir` yet. */
export function safeFileName(dir: string, original: string): string {
  const ext = extension(original);
  const base = path.basename(original, path.extname(original)).replace(/[^a-zA-Z0-9_\-. ]+/g, '').trim().replace(/\s+/g, '_') || 'file';
  let name = `${base}${ext}`;
  for (let n = 2; fs.existsSync(path.join(dir, name)); n++) name = `${base}_${n}${ext}`;
  return name;
}

/** Every supported media file in a folder, recursively (hidden files and folders are skipped). */
export function mediaFilesIn(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.'))
    .flatMap((e) => {
      const file = path.join(dir, e.name);
      return e.isDirectory() ? mediaFilesIn(file) : kindOf(e.name) ? [file] : [];
    })
    .sort();
}

/**
 * How to turn a file into one the browser can decode, or null if it already can. Video whose picture plays but whose
 * sound doesn't only has its audio re-encoded (fast). Anything else becomes an H.264/AAC MP4, a PNG or an AAC M4A.
 */
function conversionFor(fileName: string, kind: LibraryItem['kind'], info: Probe): { ext: string; args: string[] } | null {
  const ext = extension(fileName);
  if (kind === 'image') return NATIVE.image.includes(ext) ? null : { ext: '.png', args: ['-frames:v', '1', '-update', '1'] };
  const aac = ['-c:a', 'aac', '-b:a', '256k'];
  if (kind === 'audio' || info.hasVideo === false) {
    const known = NATIVE.audio.includes(ext) || NATIVE.video.includes(ext);
    if (known && (!info.audioCodec || WEB_AUDIO_CODECS.includes(info.audioCodec))) return null;
    return { ext: '.m4a', args: ['-vn', ...aac] };
  }
  const codec = info.videoCodec ?? '';
  // Chromium has no decoder for 10/12-bit H.264
  const pictureOk = WEB_VIDEO_CODECS.includes(codec) && !(codec === 'h264' && /1[02]/.test(info.pixFmt ?? ''));
  // No browser plays the formats that editors use for see-through video, and H.264 would make it solid.
  if (!pictureOk && info.hasAlpha) return { ext: '.webm', args: ['-map', '0:v:0', '-map', '0:a:0?', ...SEE_THROUGH, '-c:a', 'libopus', '-b:a', '192k'] };
  const isMp4 = ['.mp4', '.mov', '.m4v'].includes(ext);
  const soundOk = !info.audioCodec || (isMp4 ? MP4_AUDIO_CODECS : WEB_AUDIO_CODECS).includes(info.audioCodec);
  if (NATIVE.video.includes(ext) && pictureOk && soundOk) return null;
  const video = pictureOk && ['h264', 'hevc', 'av1'].includes(codec) ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p'];
  const audio = info.audioCodec && ['aac', 'mp3'].includes(info.audioCodec) ? ['-c:a', 'copy'] : aac;
  return { ext: '.mp4', args: ['-map', '0:v:0', '-map', '0:a:0?', ...video, ...audio, '-movflags', '+faststart'] };
}

/** Replace a file in <project>/media with a copy the browser can play, if it needs one. */
async function browserFriendly(mediaDir: string, fileName: string, kind: LibraryItem['kind'], info: Probe): Promise<{ fileName: string; info: Probe }> {
  const conv = conversionFor(fileName, kind, info);
  if (!conv) return { fileName, info };
  const src = path.join(mediaDir, fileName);
  const sameExt = extension(fileName) === conv.ext;
  const out = sameExt ? fileName : safeFileName(mediaDir, path.basename(fileName, path.extname(fileName)) + conv.ext);
  const tmp = path.join(mediaDir, `.${out}.converting${conv.ext}`);
  try {
    await ffmpeg(['-i', src, ...conv.args, tmp]);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw new Error(`could not convert ${fileName} into a format the browser can play: ${(e as Error).message}`);
  }
  if (!sameExt) fs.rmSync(src, { force: true });
  fs.renameSync(tmp, path.join(mediaDir, out));
  return { fileName: out, info: await probe(path.join(mediaDir, out)) };
}

/**
 * Build a library entry for a file that is already in <project>/media. Files the browser can't decode (AVI, ProRes,
 * TIFF, AIFF) are converted first, so the entry's `file` may differ from `importedName`.
 */
export async function describeMedia(projectDir: string, importedName: string): Promise<ImportedMedia> {
  const importedKind = kindOf(importedName)!;
  const suggestedId = assetName(importedName, importedKind);
  if (importedKind === 'font') {
    // The editor loads fonts itself (FontFace) under their library id, which has to work as a CSS family name.
    return { suggestedId: /^[a-z]/.test(suggestedId) ? suggestedId : `font-${suggestedId}`, file: `media/${importedName}`, kind: 'font' };
  }
  const mediaDir = path.join(projectDir, 'media');
  const probed = extension(importedName) === '.svg' ? {} : await probe(path.join(mediaDir, importedName));
  const { fileName, info } = await browserFriendly(mediaDir, importedName, importedKind, probed);
  const kind = kindOf(fileName)!;
  const item: ImportedMedia = { suggestedId, file: `media/${fileName}`, kind: kind === 'video' && info.hasVideo === false ? 'audio' : kind };
  if (info.width) item.width = info.width;
  if (info.height) item.height = info.height;
  if (item.kind !== 'image' && info.duration) item.duration = info.duration;
  if (item.kind === 'video') item.hasAudio = !!info.hasAudio;
  return item;
}

/** The project with `hasAudio` filled in for every video. An entry written by hand can leave it out, so look in the file. */
export async function withKnownAudio(project: Project, projectDir: string): Promise<Project> {
  const known = async (item: LibraryItem) =>
    item.kind === 'video' && item.hasAudio === undefined ? { ...item, hasAudio: !!(await probe(path.join(projectDir, item.file))).hasAudio } : item;
  return { ...project, library: await Promise.all(project.library.map(known)) };
}

/**
 * Save a microphone recording in <project>/media, cleaned up with the "pro" voice chain. The untouched recording stays
 * in media/raw/ under the same name. If the clean-up fails the take is kept as it is, and `warning` says so.
 */
export async function saveRecording(projectDir: string, data: Buffer): Promise<{ item: ImportedMedia; warning?: string }> {
  const mediaDir = path.join(projectDir, 'media');
  const rawDir = path.join(mediaDir, 'raw');
  fs.mkdirSync(rawDir, { recursive: true });
  const fileName = safeFileName(mediaDir, 'voice.wav');
  const raw = path.join(rawDir, safeFileName(rawDir, fileName));
  const tmp = path.join(mediaDir, `.${fileName}.upload`);
  fs.writeFileSync(tmp, data);
  try {
    await ffmpeg(['-i', tmp, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', raw]);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  let warning: string | undefined;
  try {
    await cleanVoice(raw, path.join(mediaDir, fileName));
  } catch (e) {
    fs.copyFileSync(raw, path.join(mediaDir, fileName));
    warning = `The voice clean-up failed, so this take is unfiltered: ${(e as Error).message}`;
    console.warn(`[voice] ${warning}`);
  }
  return { item: await describeMedia(projectDir, fileName), warning };
}
