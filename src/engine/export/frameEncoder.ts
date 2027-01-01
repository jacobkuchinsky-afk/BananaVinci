// Turns the export's canvas into something to send to the server, once per frame.
import type { ExportSettings } from '../../shared/protocol';

/** How long the encoder gets for a trial frame. The very first one can take over a second. */
const TRIAL_MS = 5000;

interface FrameEncoder {
  format: ExportSettings['video'];
  /** Take the canvas as it is now, as frame number `f`. */
  encode(f: number): void;
  /** Frames sent to the server so far, and frames taken but not sent yet. */
  sent(): number;
  unsent(): number;
  /** Send everything that was taken. */
  flush(): Promise<void>;
  close(): void;
}

interface Output {
  send(frame: BufferSource): void;
  /** `sent` or `unsent` changed. */
  changed(): void;
  failed(message: string): void;
}

/**
 * Encodes H.264 on the graphics card when the browser can (WebCodecs): a frame is then tens of kilobytes. Otherwise it
 * sends raw pixels for ffmpeg to encode, about 8 MB for a 1080p frame, which is several times slower.
 */
export async function createFrameEncoder(canvas: HTMLCanvasElement, { fps, crf }: { fps: number; crf: number }, out: Output): Promise<FrameEncoder> {
  const config = await h264Config(canvas.width, canvas.height, fps);
  return config ? h264(canvas, config, fps, crf, out) : raw(canvas, out);
}

async function h264Config(width: number, height: number, framerate: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  // High profile, at level 5.1 (up to 4K at 30 fps) or else 4.0 (1080p)
  for (const codec of ['avc1.640033', 'avc1.640028']) {
    const config: VideoEncoderConfig = { codec, width, height, framerate, hardwareAcceleration: 'prefer-hardware', bitrateMode: 'quantizer', avc: { format: 'annexb' } };
    const { supported } = await VideoEncoder.isConfigSupported(config).catch(() => ({ supported: false }));
    if (supported) return (await delivers(config)) ? config : null;
  }
  return null;
}

/**
 * Whether the encoder gives a frame back. On GitHub's Macs, Chrome's says that it supports the size, takes every frame, and
 * never returns one: sometimes only for small pictures, sometimes for all. There is no error, so an export would wait forever.
 */
async function delivers(config: VideoEncoderConfig): Promise<boolean> {
  let delivered = false;
  let giveUp: ReturnType<typeof setTimeout> | undefined;
  const encoder = new VideoEncoder({ output: () => (delivered = true), error: () => {} });
  try {
    encoder.configure(config);
    const canvas = new OffscreenCanvas(config.width, config.height);
    canvas.getContext('2d')!.fillRect(0, 0, config.width, config.height);
    const frame = new VideoFrame(canvas, { timestamp: 0 });
    encoder.encode(frame, { keyFrame: true, avc: { quantizer: 30 } } as VideoEncoderEncodeOptions);
    frame.close();
    await Promise.race([encoder.flush(), new Promise((resolve) => (giveUp = setTimeout(resolve, TRIAL_MS)))]);
  } catch {
    // it said no after all
  } finally {
    clearTimeout(giveUp);
    if (encoder.state !== 'closed') encoder.close();
  }
  return delivered;
}

function h264(canvas: HTMLCanvasElement, config: VideoEncoderConfig, fps: number, crf: number, out: Output): FrameEncoder {
  const keyframeEvery = Math.round(fps * 2);
  let sent = 0;
  let taken = 0;
  const encoder = new VideoEncoder({
    output(chunk) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      out.send(data);
      sent++;
      out.changed();
    },
    error: (e) => out.failed(`Video encoder failed: ${e.message}`),
  });
  encoder.configure(config);
  return {
    format: 'h264',
    encode(f) {
      const frame = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / fps), duration: Math.round(1e6 / fps) });
      // the quantizer works like x264's CRF: same numbers, same look. (TypeScript doesn't know `avc.quantizer` yet.)
      encoder.encode(frame, { keyFrame: f % keyframeEvery === 0, avc: { quantizer: crf } } as VideoEncoderEncodeOptions);
      frame.close();
      taken++;
    },
    sent: () => sent,
    unsent: () => taken - sent,
    flush: () => encoder.flush(),
    close: () => encoder.state !== 'closed' && encoder.close(),
  };
}

function raw(canvas: HTMLCanvasElement, out: Output): FrameEncoder {
  let sent = 0;
  return {
    format: 'rgba',
    encode() {
      // not canvas.toBlob(): browsers run it when they're idle, which can take a second per frame
      out.send(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data);
      sent++;
    },
    sent: () => sent,
    unsent: () => 0,
    flush: async () => {},
    close: () => {},
  };
}
