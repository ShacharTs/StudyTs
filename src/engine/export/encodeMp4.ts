/**
 * Encodes canvas frames into an H.264 MP4 with WebCodecs. The muxer only accepts H.264 here, so an
 * unsupported browser fails loudly rather than producing a file the user cannot play.
 */
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

// Tried in order: Level 4.2 for >30 fps, then High 4.0, Main 4.0, Baseline 3.1.
const H264_CODEC_STRINGS = ['avc1.640028', 'avc1.4d0028', 'avc1.42001f'];
const H264_HIGH_FPS_CODEC_STRINGS = ['avc1.64002a', 'avc1.4d002a', ...H264_CODEC_STRINGS];
const BASE_VIDEO_FPS = 30;
const VIDEO_BITRATE = 8000000;
// A keyframe every two seconds keeps seeking in the file cheap.
const KEYFRAME_INTERVAL_SECONDS = 2;
// Caps how far the encoder may fall behind the canvas; past this the frame loop waits for it to drain.
const MAX_ENCODE_QUEUE = 8;
const DRAIN_POLL_MS = 10;
const MP4_MIME = 'video/mp4';
const MICROSECONDS_PER_SECOND = 1_000_000;

const bitrateForFps = (fps: number): number => Math.round((VIDEO_BITRATE * Math.max(BASE_VIDEO_FPS, fps)) / BASE_VIDEO_FPS);
const codecsForFps = (fps: number): readonly string[] => (fps > BASE_VIDEO_FPS ? H264_HIGH_FPS_CODEC_STRINGS : H264_CODEC_STRINGS);

class Mp4UnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Mp4UnsupportedError';
  }
}

export interface Mp4EncoderOptions {
  width: number;
  height: number;
  fps: number;
  /** A sound track for the whole video (the spoken narration). Left out when the browser cannot encode audio. */
  audio?: AudioBuffer | null;
}

// AAC plays everywhere; Opus in MP4 is the fallback where the system has no AAC encoder.
const AUDIO_CODECS = [
  { codec: 'mp4a.40.2', muxer: 'aac' },
  { codec: 'opus', muxer: 'opus' },
] as const;
const AUDIO_BITRATE = 128000;
const AUDIO_CHUNK_FRAMES = 4800;

type AudioCodec = (typeof AUDIO_CODECS)[number];

async function pickAudioCodec(audio: AudioBuffer | null | undefined): Promise<AudioCodec | null> {
  if (!audio || typeof AudioEncoder === 'undefined') return null;
  for (const option of AUDIO_CODECS) {
    const support = await AudioEncoder.isConfigSupported({ codec: option.codec, sampleRate: audio.sampleRate, numberOfChannels: audio.numberOfChannels, bitrate: AUDIO_BITRATE }).catch(() => null);
    if (support?.supported) return option;
  }
  return null;
}

// Feeds the whole sound track to the encoder in short planar pieces.
async function encodeAudio(muxer: Muxer<ArrayBufferTarget>, audio: AudioBuffer, codec: AudioCodec): Promise<void> {
  let failure: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (error) => {
      failure = error;
    },
  });
  try {
    encoder.configure({ codec: codec.codec, sampleRate: audio.sampleRate, numberOfChannels: audio.numberOfChannels, bitrate: AUDIO_BITRATE });
    for (let start = 0; start < audio.length; start += AUDIO_CHUNK_FRAMES) {
      const frames = Math.min(AUDIO_CHUNK_FRAMES, audio.length - start);
      const data = new Float32Array(frames * audio.numberOfChannels);
      for (let channel = 0; channel < audio.numberOfChannels; channel += 1) data.set(audio.getChannelData(channel).subarray(start, start + frames), channel * frames);
      const piece = new AudioData({ format: 'f32-planar', sampleRate: audio.sampleRate, numberOfFrames: frames, numberOfChannels: audio.numberOfChannels, timestamp: Math.round((start / audio.sampleRate) * MICROSECONDS_PER_SECOND), data });
      try {
        encoder.encode(piece);
      } finally {
        piece.close();
      }
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}

export interface Mp4Encoder {
  addFrame(canvas: HTMLCanvasElement, timestampUs: number, durationUs?: number): Promise<void>;
  finish(): Promise<Blob>;
  /** Releases the encoder without producing a file; safe after finish or an encoder error. */
  dispose(): void;
  getDrainMs?: () => number;
}

async function pickH264Codec({ width, height, fps }: Mp4EncoderOptions, bitrate: number): Promise<string> {
  if (typeof VideoEncoder === 'undefined') {
    throw new Mp4UnsupportedError('This browser has no WebCodecs video encoder, so MP4 export is unavailable.');
  }
  for (const codec of codecsForFps(fps)) {
    const support = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate, framerate: fps });
    if (support.supported) return codec;
  }
  throw new Mp4UnsupportedError('This browser cannot encode H.264 video, so MP4 export is unavailable.');
}

async function waitForDrain(encoder: VideoEncoder, hasFailed: () => boolean): Promise<void> {
  while (encoder.encodeQueueSize > MAX_ENCODE_QUEUE && encoder.state !== 'closed' && !hasFailed()) {
    await new Promise((resolve) => setTimeout(resolve, DRAIN_POLL_MS));
  }
}

export async function createMp4Encoder(options: Mp4EncoderOptions): Promise<Mp4Encoder> {
  const { width, height, fps } = options;
  const bitrate = bitrateForFps(fps);
  const keyframeIntervalFrames = Math.max(1, Math.round(fps * KEYFRAME_INTERVAL_SECONDS));
  const codec = await pickH264Codec(options, bitrate);
  const audioCodec = await pickAudioCodec(options.audio);
  const audio = audioCodec && options.audio ? { buffer: options.audio, codec: audioCodec } : null;
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height },
    ...(audio && { audio: { codec: audio.codec.muxer, numberOfChannels: audio.buffer.numberOfChannels, sampleRate: audio.buffer.sampleRate } }),
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;
  // The muxer writes the track header from the first chunk's decoder configuration. A stream that never carried one cannot be
  // finished, and finalize() would then fail inside the muxer with a null-property error that says nothing about why.
  let sawDecoderConfig = false;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (meta?.decoderConfig) sawDecoderConfig = true;
      // The browser swallows an error thrown from this callback, and the muxer would then finish with an empty track and
      // crash with a null-property error. Keeping the reason lets finish() report what really went wrong.
      try {
        muxer.addVideoChunk(chunk, meta);
      } catch (cause) {
        encoderError ??= cause instanceof Error ? cause : new Error(String(cause));
      }
    },
    error: (err) => {
      encoderError = err;
    },
  });
  // 'avc' (length-prefixed) is the format an MP4 holds, and it is the one that makes the browser attach the avcC description.
  encoder.configure({ codec, width, height, bitrate, framerate: fps, avc: { format: 'avc' } });

  const throwIfFailed = () => {
    if (encoderError) throw encoderError;
  };

  let frameCount = 0;
  let drainMs = 0;
  return {
    async addFrame(canvas, timestampUs, durationUs = Math.round(MICROSECONDS_PER_SECOND / fps)) {
      throwIfFailed();
      if (encoder.encodeQueueSize > MAX_ENCODE_QUEUE) {
        const drainStart = performance.now();
        await waitForDrain(encoder, () => Boolean(encoderError));
        drainMs += performance.now() - drainStart;
      }
      throwIfFailed();
      // The VideoFrame wraps the canvas pixels at this instant, so it must be closed right after encoding.
      // The duration is required: without it every encoded chunk has a null duration, which the muxer refuses.
      const frame = new VideoFrame(canvas, { timestamp: timestampUs, duration: durationUs });
      try {
        encoder.encode(frame, { keyFrame: frameCount % keyframeIntervalFrames === 0 });
      } finally {
        frame.close();
      }
      frameCount += 1;
    },
    async finish() {
      await encoder.flush();
      throwIfFailed();
      encoder.close();
      if (audio) await encodeAudio(muxer, audio.buffer, audio.codec);
      if (!sawDecoderConfig) throw new Mp4UnsupportedError('The browser video encoder gave no decoder configuration, so the MP4 cannot be finished.');
      muxer.finalize();
      return new Blob([target.buffer], { type: MP4_MIME });
    },
    dispose() {
      if (encoder.state !== 'closed') encoder.close();
    },
    getDrainMs() {
      return drainMs;
    },
  };
}
