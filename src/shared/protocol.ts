// Everything the browser and the server say to each other. Both sides import these types, so a renamed message or
// field is a type error instead of a feature that silently stops working.
import type { Asset, AssetRequest, LinkedFolder } from '../format/assets';
import type { LibraryItem, Project } from '../format/schema';
import type { SourceTranscript } from '../format/transcript';

// ----------------------------------------------------------------------------- REST replies (src/state/api.ts)
export interface ProjectInfo {
  name: string;
  file: string;
  modified: number;
}

/** A media file that was just copied into a project. The browser gives it a unique library id. */
export type ImportedMedia = Omit<LibraryItem, 'id'> & { suggestedId: string };

export type LibraryAsset = Asset & { missing?: boolean };

export interface AssetList {
  assets: LibraryAsset[];
  folders: LinkedFolder[];
  dir: string;
}

export interface AddAssetsResult {
  added: Asset[];
  existing: Asset[]; // already in the library (same file, or identical contents)
  skipped: string[]; // unsupported or unreadable files
  folders: string[]; // folders that were linked
}

export interface FulfilledRequest {
  request: AssetRequest;
  asset: Asset;
}

export interface SttStatus {
  engine: { ok: boolean; message: string };
  models: string[];
  defaultModel: string;
}

export interface Transcripts {
  sources: Record<string, SourceTranscript>;
  files?: { yaml: string; srt: string };
}

/** Seconds of a source file: [start, end]. */
export type TimeRange = [number, number];

/** An all-keyframe copy of part of a video. `start` is the source time of its first frame. */
export interface RangeProxy {
  start: number;
  end: number;
  file: string; // project-relative
}

export interface ExportProxies {
  files: Record<string, string>; // library file -> copy of the whole file
  ranges: Record<string, RangeProxy[]>; // library file -> copies of the stretches that were asked for
}

// ----------------------------------------------------------------------------- the /ws socket
export interface SttProgress {
  phase: 'preparing' | 'transcribing' | 'done';
  item?: string;
  index?: number;
  total?: number;
  pct?: number; // 0..1 within the current item
}

export type ServerMessage =
  | { type: 'file-changed'; project: string; text: string }
  | { type: 'media-changed'; project: string; file: string }
  | { type: 'script-changed'; project: string; text: string | null }
  | { type: 'assets-changed' }
  | { type: 'asset-requests-changed' }
  | ({ type: 'stt-progress'; project: string } & SttProgress)
  | { type: 'stt-done'; project: string; transcribed: string[] }
  | { type: 'stt-error'; project: string; message: string }
  | { type: 'export-ready' }
  | { type: 'export-ack'; frame: number }
  | { type: 'export-done'; project: string; file: string }
  | { type: 'export-error'; message: string };

export interface ExportSettings {
  start: number;
  end: number;
  fps: number;
  width: number;
  height: number;
  crf: number;
  fileName?: string;
  /** What the browser sends per frame: raw RGBA pixels (encoded by ffmpeg), or H.264 it encoded itself (copied). */
  video: 'rgba' | 'h264';
}

/** Between 'export-start' and 'export-end' the browser also sends one binary message per frame. */
export type ClientMessage =
  | { type: 'export-start'; projectName: string; project: Project; settings: ExportSettings }
  | { type: 'export-end' }
  | { type: 'export-cancel' };

// ----------------------------------------------------------------------------- the /ws/listen socket (teleprompter)
export type ListenServerMessage = { type: 'ready'; engine: string } | { type: 'heard'; text: string; ms?: number } | { type: 'error'; message: string };
/** The browser also sends its microphone as binary messages: 16 kHz mono int16. */
export type ListenClientMessage = { type: 'prompt'; text: string };
