// The offline export (scripts/export.mjs, the rig page's `?export=1`): the show drawn frame by frame on its own clock,
// exactly 1/fps of song time a frame from the show's start to its end, whatever the wall clock does, and each frame
// encoded in the page with WebCodecs. Faster than real time where the card is (a frame costs what the GPU takes, not a
// 60th of a second), and never a dropped or doubled frame where it is not: the loop waits on the encoder.
//
// The clock and the loop are here and plain (export.test.ts); the drawing is main.ts's own frame, the same as at play
// speed (the dissolves, the band, the wall, everything reads the song time it is given, never the wall clock), with
// three's own frame counted once a frame as its animation loop counts it at play speed (main.ts exportShow: without
// that, three's passes drawn once a frame were shown again wherever no browser frame fell between two of the export's).

/** The frames of an export: frame k shows song time `timeAt(k)` = start + k/fps, its timestamp in the stream
 *  `timestampUs(k)`. The last frame is the last one before the end; the video runs `frames / fps` seconds. */
export interface ExportClock {
  start: number;
  end: number;
  fps: number;
  frames: number;
  /** seconds of video: frames / fps (the audio is cut to it) */
  durationS: number;
  timeAt(k: number): number;
  timestampUs(k: number): number;
}

/** The export's clock over the show's window (`from`/`to` narrow it, in song seconds, inside the window). Each frame's
 *  time is computed from its number, never summed step by step, so the thousandth frame is as exact as the first. */
export function exportClock(window: { start: number; end: number }, fps: number, range: { from?: number; to?: number } = {}): ExportClock {
  if (!Number.isInteger(fps) || fps < 1 || fps > 240) throw new Error(`the export's frame rate must be a whole number of frames a second, 1-240 (got ${fps})`);
  const start = Math.max(window.start, Number.isFinite(range.from) ? (range.from as number) : window.start);
  const end = Math.min(window.end, Number.isFinite(range.to) ? (range.to as number) : window.end);
  if (!(end > start)) throw new Error(`nothing to export: ${start.toFixed(3)}-${end.toFixed(3)} s (the show's window is ${window.start.toFixed(3)}-${window.end.toFixed(3)} s)`);
  // (a hair under a whole frame's worth is not a frame: 10 s at 60 fps is 600 frames, not 601)
  const frames = Math.max(1, Math.ceil((end - start) * fps - 1e-6));
  return {
    start, end, fps, frames, durationS: frames / fps,
    timeAt: (k) => start + k / fps,
    timestampUs: (k) => Math.round((k * 1e6) / fps),
  };
}

/** What the loop asks of the page: draw the show at song time t (dt: the step, 1/fps), then take the frame just drawn
 *  (its number, its timestamp, whether it is to be a key frame). `capture` may wait (the encoder's queue): the next
 *  frame is not drawn until it has. A draw may take its time too (the game's words over the picture: game-film.ts). */
export interface FrameHooks {
  draw(t: number, dt: number): void | Promise<void>;
  capture(k: number, timestampUs: number, keyFrame: boolean): void | Promise<void>;
  progress?(done: number, frames: number): void;
  cancelled?(): boolean;
}

/** Every frame of the clock in order: draw, then capture. A key frame every `keyEvery` frames (default two seconds),
 *  so a player can seek in the file. Returns the frames drawn. */
export async function runFrames(clock: ExportClock, hooks: FrameHooks, keyEvery = clock.fps * 2): Promise<number> {
  const dt = 1 / clock.fps;
  for (let k = 0; k < clock.frames; k++) {
    if (hooks.cancelled?.()) throw new Error(`the export was cancelled at frame ${k} of ${clock.frames}`);
    const drawn = hooks.draw(clock.timeAt(k), dt);
    if (drawn) await drawn;
    await hooks.capture(k, clock.timestampUs(k), k % keyEvery === 0);
    hooks.progress?.(k + 1, clock.frames);
  }
  return clock.frames;
}

// H.264 levels (ITU-T H.264 table A-1): level_idc, the most macroblocks a frame, the most macroblocks a second
const AVC_LEVELS: [number, number, number][] = [
  [30, 1620, 40500], [31, 3600, 108000], [32, 5120, 216000], [40, 8192, 245760], [41, 8192, 245760], [42, 8704, 522240],
  [50, 22080, 589824], [51, 36864, 983040], [52, 36864, 2073600],
];

/** The codec string for H.264 High profile at the lowest level that holds the frame size and rate
 *  (2560x1440 at 60: avc1.640033, level 5.1; 1920x1080 at 30: avc1.640028, level 4.0). */
export function avcCodec(width: number, height: number, fps: number): string {
  const mbs = Math.ceil(width / 16) * Math.ceil(height / 16);
  const level = AVC_LEVELS.find(([, frame, rate]) => mbs <= frame && mbs * fps <= rate);
  if (!level) throw new Error(`H.264 has no level for ${width}x${height} at ${fps} fps`);
  return `avc1.6400${level[0].toString(16).padStart(2, "0")}`;
}

/** The default bitrate: 40 Mbit/s at 2560x1440 and 60 fps, the same bits a pixel elsewhere (1920x1080 at 30: 11.5),
 *  in half-megabit steps. */
export function defaultBitrate(width: number, height: number, fps: number): number {
  const mbps = (40 * width * height * fps) / (2560 * 1440 * 60);
  return Math.max(1, Math.round(mbps * 2) / 2) * 1e6;
}

/** Where the encoded stream goes: `chunks` takes a run of H.264 (Annex B) as base64, in order; the export waits for
 *  it. scripts/export.mjs exposes both on the page (puppeteer's exposeFunction). */
export interface ExportSink {
  chunks(base64: string): Promise<unknown>;
  progress?(info: { frame: number; frames: number; t: number; seconds: number }): unknown;
}

export interface ExportOptions {
  /** bits a second (default: defaultBitrate) */
  bitrate?: number;
  /** the frames the encoder may hold before the loop waits for it (default 3) */
  maxQueue?: number;
  /** the bytes gathered before they go to the sink (default 4 MB) */
  batchBytes?: number;
  keyEvery?: number;
  /** the encoder asked for: "prefer-hardware" (the default, else whatever the browser has), "prefer-software", "no-preference" */
  acceleration?: HardwareAcceleration;
}

export interface ExportSummary {
  frames: number;
  chunks: number;
  keyFrames: number;
  bytes: number;
  codec: string;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  /** "prefer-hardware" where the browser has an encoder on the card for this config, else "no-preference" */
  acceleration: string;
  /** the colour space the encoder says its stream is in (its decoder config), null where it says none */
  colorSpace: VideoColorSpaceInit | null;
  /** the frame rate the encoder was told (30 for the card's encoder above 1080p at 60, see encodeShow) */
  rateHint: number;
  start: number;
  end: number;
  durationS: number;
  /** the wall time of the draw-and-encode loop, and its frames a second */
  seconds: number;
  rate: number;
  /** where the loop's time went (ms in all): drawing (the CPU's side; the card works on behind it), taking the frame
   *  from the canvas and handing it to the encoder, waiting for the encoder's queue, waiting for the sink */
  timings: { draw: number; capture: number; encoder: number; sink: number };
}

const b64 = async (b: Uint8Array): Promise<string> => {
  const own = (b as unknown as { toBase64?: () => string }).toBase64;
  if (typeof own === "function") return own.call(b);
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => { const s = String(r.result); resolve(s.slice(s.indexOf(",") + 1)); };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(new Blob([b as BlobPart]));
  });
};

/** Draw every frame of the clock on the canvas and encode it (H.264 High, the card's encoder where the browser has one),
 *  sending the stream to the sink as it comes. Each frame is taken from the canvas the moment it is drawn
 *  (`new VideoFrame(canvas)`), and the loop waits whenever the encoder holds `maxQueue` frames, so none is dropped. */
export async function encodeShow(canvas: HTMLCanvasElement, clock: ExportClock, draw: (t: number, dt: number) => void | Promise<void>, sink: ExportSink, opts: ExportOptions = {}): Promise<ExportSummary> {
  if (typeof VideoEncoder === "undefined") throw new Error("this browser has no WebCodecs VideoEncoder");
  const width = canvas.width, height = canvas.height, fps = clock.fps;
  const codec = avcCodec(width, height, fps);
  const bitrate = opts.bitrate ?? defaultBitrate(width, height, fps);
  let config: VideoEncoderConfig = { codec, width, height, bitrate, framerate: fps, bitrateMode: "variable", latencyMode: "quality", avc: { format: "annexb" } };
  // the card's encoder first. Chrome offers it on Windows at 30 fps at the most above 1080p (what it reads of the
  // card's encoder; the card encodes 1440p far faster than that). The frame rate is only the rate control's hint, the
  // bits it gives a frame: where the card is refused at the show's rate it is told 30, and the bitrate a second is
  // scaled to match (30/60 of it at 60 fps), so each frame gets the bits it would have had
  const supported = async (c: VideoEncoderConfig) => (await VideoEncoder.isConfigSupported(c)).supported;
  const hinted = { ...config, framerate: 30, bitrate: Math.round((bitrate * 30) / fps) };
  let acceleration: HardwareAcceleration = opts.acceleration ?? "prefer-hardware";
  if (!(await supported({ ...config, hardwareAcceleration: acceleration }))) {
    if (acceleration === "prefer-hardware" && fps > 30 && (await supported({ ...hinted, hardwareAcceleration: acceleration }))) config = hinted;
    else {
      acceleration = "no-preference";
      if (!(await supported({ ...config, hardwareAcceleration: acceleration }))) throw new Error(`this browser cannot encode ${codec} at ${width}x${height}, ${fps} fps`);
    }
  }
  const maxQueue = opts.maxQueue ?? 3, batchBytes = opts.batchBytes ?? 4 << 20;
  let pending: Uint8Array[] = [], pendingBytes = 0, chunks = 0, keyFrames = 0, bytes = 0;
  let failure: Error | null = null;
  let colorSpace: VideoColorSpaceInit | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (meta?.decoderConfig?.colorSpace && !colorSpace) colorSpace = { ...meta.decoderConfig.colorSpace };
      const b = new Uint8Array(chunk.byteLength);
      chunk.copyTo(b);
      pending.push(b); pendingBytes += b.byteLength; bytes += b.byteLength; chunks++;
      if (chunk.type === "key") keyFrames++;
    },
    error: (e) => { failure = e instanceof Error ? e : new Error(String(e)); },
  });
  encoder.configure({ ...config, hardwareAcceleration: acceleration });
  // the stream goes out in order, one batch after another; the loop waits when two are still on their way
  let sending: Promise<unknown> = Promise.resolve(), inFlight = 0;
  const send = () => {
    if (!pending.length) return;
    const all = new Uint8Array(pendingBytes);
    let o = 0;
    for (const p of pending) { all.set(p, o); o += p.byteLength; }
    pending = []; pendingBytes = 0; inFlight++;
    sending = sending.then(async () => { await sink.chunks(await b64(all)); inFlight--; });
  };
  const drained = () => new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the encoder held ${encoder.encodeQueueSize} frames for 60 s`)), 60000);
    encoder.addEventListener("dequeue", () => { clearTimeout(timer); resolve(); }, { once: true });
  });
  const frameUs = Math.round(1e6 / fps);
  const timings = { draw: 0, capture: 0, encoder: 0, sink: 0 };
  const t0 = performance.now();
  let lastReport = t0;
  try {
    await runFrames(clock, {
      draw: (t, dt) => {
        const a = performance.now(), done = () => { timings.draw += performance.now() - a; }, p = draw(t, dt);
        if (p) return p.then(done);
        done();
      },
      capture: async (k, timestamp, keyFrame) => {
        if (failure) throw failure;
        const a = performance.now();
        const frame = new VideoFrame(canvas, { timestamp, duration: frameUs, alpha: "discard" });
        encoder.encode(frame, { keyFrame });
        frame.close();
        const b = performance.now();
        while (encoder.encodeQueueSize > maxQueue && !failure) await drained();
        const c = performance.now();
        if (pendingBytes >= batchBytes) { send(); if (inFlight > 2) await sending; }
        timings.capture += b - a; timings.encoder += c - b; timings.sink += performance.now() - c;
        if (failure) throw failure;
      },
      progress: (done, frames) => {
        const now = performance.now();
        if (now - lastReport < 1000 && done < frames) return;
        lastReport = now;
        sink.progress?.({ frame: done, frames, t: clock.timeAt(done - 1), seconds: (now - t0) / 1000 });
      },
    }, opts.keyEvery);
    await encoder.flush();
    if (failure) throw failure;
    send();
    await sending;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  const seconds = (performance.now() - t0) / 1000;
  if (chunks !== clock.frames) throw new Error(`the encoder gave ${chunks} frames for the ${clock.frames} drawn`);
  return { frames: clock.frames, chunks, keyFrames, bytes, codec, width, height, fps, bitrate, acceleration, rateHint: config.framerate ?? fps, colorSpace, start: clock.start, end: clock.end, durationS: clock.durationS, seconds, rate: clock.frames / seconds, timings };
}
