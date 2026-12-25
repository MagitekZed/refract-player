// Export a song's generated show to an MP4 with its audio, without screen recording and as fast as the card draws it:
// the rig page in headless Chrome (as bench.mjs drives it, WebGPU on the real GPU) with `?export=1` draws every frame
// on the export's own clock, exactly 1/fps of song time apart from the show's start to its end (src/export.ts), and
// encodes each with WebCodecs (H.264 High, the card's encoder where Chrome has one); the stream comes back here through
// puppeteer's exposeFunction, and ffmpeg muxes it with the track's decoded mix (its mix.wav in the work dir, found as
// the dev server finds it) into <work dir>/exports/<slug>.mp4; an AV1 copy is that MP4 transcoded on the card.
//
//   node scripts/export.mjs <slug> [concert|drive|game] [1440p60|1440p30|1080p60|1080p30] [h264|h264+av1|av1] [--seed n|own] [--mbps n]
//                                  [--av1-cq n] [--from s] [--to s] [--out file.mp4] [--keep] [--anyway]
//
// `drive` exports the song's night drive (drive.html) in place of its concert, the same way. `game` a run of the game's:
// `--presses run.json`, a list of [time, -1 or 1], one for each lane change left or right, on `--level` (expert), on the traffic of
// the track's own seed unless `--seed` gives the one it was driven on; with its
// score and its words over the picture and its sounds over the song (src/drive/game-film.ts).
//
// The picture and the files mix and match (scripts/export-settings.ts): 1440p60 and h264 by default; `h264+av1` writes
// the H.264 MP4 and an AV1 copy beside it (<name>-av1.mp4, about a fifth of the size), `av1` the AV1 copy alone (the
// H.264 MP4 is made all the same, as its source, and left in the temp folder). `--fps 60|30` and `--res
// WIDTHxHEIGHT|1440p|1080p` set the picture by parts. The rig's dev server must be up (npm run dev;
// RIG_URL=http://localhost:<port> for another). The bitrate is 40 Mbit/s at 1440p60, the same bits a pixel elsewhere
// (`--mbps`), twice that for the drive; the AV1 copy's quality is `--av1-cq` (36, the drive's 32: VMAF 97 against the
// H.264; lower is better and bigger). A setting other than the defaults names the file after it
// (sandstorm-1080p30.mp4, sandstorm-seed7-av1.mp4). The seed is a random one unless `--seed` gives one (as the player's
// dice draws, so each export is another show), named in the file; `--seed own` is the track's own (the player's show
// before the dice), named without one. `--from`/`--to` export a part of the show (song seconds); `--keep` keeps the temp folder; `--anyway` exports while the player has an
// import running (the two share the card). Needs Chrome or Edge (CHROME=<path>) and ffmpeg on PATH.
import { spawn, execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { resolvePaths } from "../server/paths.ts";
import { Library } from "../server/library.ts";
import { VIDEO, CODECS, VIEWS, DEFAULTS, parseRes, settingOf, seedOf, videoName, outputFiles, pressesOf, FILMED_LEVEL } from "./export-settings.ts";
import { isLevel, LEVELS } from "../src/drive/game-level.ts";
import { defaultBitrate } from "../src/export.ts";

const URL_BASE = process.env.RIG_URL ?? "http://localhost:5191";
const USAGE = "usage: node scripts/export.mjs <slug> [concert|drive|game --presses run.json --level l] [1440p60|1440p30|1080p60|1080p30] [h264|h264+av1|av1] [--seed n|own] [--mbps n] [--av1-cq n] [--from s] [--to s] [--out file.mp4] [--keep] [--anyway]";

function args(argv) {
  const o = { slug: null, view: DEFAULTS.view, picture: { ...VIDEO[DEFAULTS.video] }, codecs: DEFAULTS.codecs, seed: null, mbps: null, av1cq: null, from: null, to: null, out: null, keep: false, anyway: false, level: FILMED_LEVEL, presses: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${a} needs a value`); return v; };
    if (a === "--fps") o.picture.fps = Number(next());
    else if (a === "--res") Object.assign(o.picture, parseRes(next()));
    else if (a === "--seed") o.seed = next();
    else if (a === "--mbps") o.mbps = Number(next());
    else if (a === "--av1-cq") o.av1cq = Number(next());
    else if (a === "--from") o.from = Number(next());
    else if (a === "--to") o.to = Number(next());
    else if (a === "--out") o.out = next();
    else if (a === "--level") o.level = next();
    else if (a === "--presses") o.presses = pressesOf(JSON.parse(fs.readFileSync(next(), "utf-8")));
    else if (a === "--keep") o.keep = true;
    else if (a === "--anyway") o.anyway = true;
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}\n${USAGE}`);
    else if (!o.slug) o.slug = a;
    else {
      // a setting by name: the view, the picture or the codecs, in any order
      const s = settingOf(a);
      if (!s) throw new Error(`"${a}" is not a setting (${Object.keys(VIEWS).join(", ")}; ${Object.keys(VIDEO).join(", ")}; ${Object.keys(CODECS).join(", ")}), and it is one track at a time\n${USAGE}`);
      if ("video" in s) o.picture = s.video; else if ("view" in s) o.view = s.view; else o.codecs = s.codecs;
    }
  }
  if (!o.slug || !/^[a-z0-9-]+$/.test(o.slug)) throw new Error(USAGE);
  if ((o.view === "game") !== !!o.presses) throw new Error("a run of the game needs --presses, and nothing else takes them");
  if (!isLevel(o.level)) throw new Error(`--level: ${LEVELS.join(", ")} (got ${o.level})`);
  if (!Number.isInteger(o.picture.fps) || o.picture.fps < 1 || o.picture.fps > 240) throw new Error(`--fps: a whole number of frames a second (got ${o.picture.fps})`);
  // (a run was driven on one seed's traffic: the track's own, unless it is told)
  o.seed = o.view === "game" && o.seed === null ? null : seedOf(o.seed);
  if (o.mbps !== null && !(o.mbps > 0)) throw new Error(`--mbps: megabits a second (got ${o.mbps})`);
  o.av1cq ??= VIEWS[o.view].av1cq;
  o.mbps ??= (defaultBitrate(o.picture.width, o.picture.height, o.picture.fps) * VIEWS[o.view].bits) / 1e6;
  if (!Number.isInteger(o.av1cq) || o.av1cq < 1 || o.av1cq > 63) throw new Error(`--av1-cq: 1-63 (got ${o.av1cq})`);
  for (const k of ["from", "to"]) if (o[k] !== null && !Number.isFinite(o[k])) throw new Error(`--${k}: song seconds`);
  return o;
}

function findBrowser() {
  const candidates = [
    process.env.CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error("no Chrome/Edge found; set CHROME=<path to chrome.exe>");
  return found;
}

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} -> ${r.status} ${(await r.text()).trim()}`);
  return r.json();
}

/** A copy of a file whose bytes two reads agree on: the work dir's drive has given back damaged bytes on a first,
 *  uncached read (2026-11-11; the analysis reads the same way, refract_analysis/reads.py). */
function verifiedCopy(src, dst) {
  const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
  let prev = fs.readFileSync(src), prevSha = sha(prev);
  for (let i = 0; i < 5; i++) {
    const again = fs.readFileSync(src), againSha = sha(again);
    if (againSha === prevSha) { fs.writeFileSync(dst, again); return { bytes: again.length, sha256: againSha, reads: i + 2 }; }
    prev = again; prevSha = againSha;
  }
  throw new Error(`${src}: no two reads of it agreed in six`);
}

function run(cmd, argv) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, argv, { stdio: ["ignore", "inherit", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => { err += d; });
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}: ${err.trim().split(/\r?\n/).slice(-8).join("\n")}`))));
  });
}

function probe(file) {
  const out = execFileSync("ffprobe", ["-v", "error", "-count_packets", "-show_entries", "stream=index,codec_type,codec_name,profile,level,width,height,r_frame_rate,nb_read_packets,start_time,duration,sample_rate,channels,color_primaries,color_transfer,color_space,color_range:format=duration,size", "-of", "json", file], { encoding: "utf-8" });
  return JSON.parse(out);
}

// the colour space the encoder reports (WebCodecs' names) as H.264's VUI codes and ffmpeg's container tags
const VUI = {
  primaries: { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 },
  transfer: { bt709: 1, smpte170m: 6, linear: 8, "iec61966-2-1": 13, pq: 16, hlg: 18 },
  matrix: { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, "bt2020-ncl": 9 },
};
const FF_TRC = { bt709: "bt709", smpte170m: "smpte170m", linear: "linear", "iec61966-2-1": "iec61966-2-1", pq: "smpte2084", hlg: "arib-std-b67" };

/** What the stream's header is set to on the way into the MP4: the H.264 level the encoder was asked for (the card's
 *  encoder writes the level of the rate it was told, 5.0 for 1440p "at 30", where 1440p60 needs 5.1), and the colour
 *  space it reports, in the header and as the MP4's tags (the encoder leaves both out). */
function streamTags(summary) {
  const idc = parseInt(summary.codec.slice(-2), 16);
  // (level_idc itself: h264_metadata reads "4.0" as 4, its names being "4", "4.1", ...)
  const bsf = [`level=${idc}`];
  const tags = [];
  const cs = summary.colorSpace;
  if (cs) {
    if (VUI.primaries[cs.primaries] !== undefined) { bsf.push(`colour_primaries=${VUI.primaries[cs.primaries]}`); tags.push("-color_primaries", cs.primaries); }
    if (VUI.transfer[cs.transfer] !== undefined) { bsf.push(`transfer_characteristics=${VUI.transfer[cs.transfer]}`); tags.push("-color_trc", FF_TRC[cs.transfer]); }
    if (VUI.matrix[cs.matrix] !== undefined) { bsf.push(`matrix_coefficients=${VUI.matrix[cs.matrix]}`); tags.push("-colorspace", cs.matrix === "bt2020-ncl" ? "bt2020nc" : cs.matrix); }
    if (typeof cs.fullRange === "boolean") { bsf.push(`video_full_range_flag=${cs.fullRange ? 1 : 0}`); tags.push("-color_range", cs.fullRange ? "pc" : "tv"); }
  }
  // (and every frame one frame long: the raw stream's frames carry no duration, and the MP4 would guess two for the last)
  return { bsf: `h264_metadata=${bsf.join(":")},setts=duration=1/(${summary.fps}*TB)`, tags };
}

const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

const fileSha = (f) => new Promise((resolve, reject) => { const h = crypto.createHash("sha256"); fs.createReadStream(f).on("data", (d) => h.update(d)).on("end", () => resolve(h.digest("hex"))).on("error", reject); });

/** A finished file into the work dir, read back until a read agrees with the file made (that drive has misread, see
 *  verifiedCopy); false where no read in three did. */
async function deliver(made, out) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const sha = await fileSha(made);
  fs.copyFileSync(made, out);
  for (let i = 0; i < 3; i++) if ((await fileSha(out)) === sha) return true;
  return false;
}

/** The AV1 copy: the H.264 MP4 transcoded on the card (NVENC's AV1, 10-bit against banding in the haze; Chrome's own AV1
 *  encoder in the page has the same 30 fps cap above 1080p and no quality target), the audio as it is, the colour as
 *  tagged; SVT-AV1 on the CPU where the card has no AV1 encoder (much slower). In the limited range of every other video:
 *  the drive's stream came out of Chrome 159 in the full one (the concert's of November, Chrome 157, in the limited),
 *  which a player or a TV that does not read the tag shows with its blacks crushed. */
async function transcodeAv1(src, dst, cq, summary, note) {
  const full = !!summary.colorSpace?.fullRange;
  const colour = streamTags({ ...summary, colorSpace: summary.colorSpace ? { ...summary.colorSpace, fullRange: false } : null }).tags;
  const range = full ? ["-vf", "scale=in_range=pc:out_range=tv:in_color_matrix=bt709:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=p010le"] : [];
  const common = ["-hide_banner", "-loglevel", "error", "-y", "-i", src, "-map", "0:v:0", "-map", "0:a:0"];
  const tail = [...range, "-pix_fmt", "p010le", ...colour, "-c:a", "copy", "-metadata", `comment=${note}`, "-movflags", "+faststart", dst];
  try {
    await run("ffmpeg", [...common, "-c:v", "av1_nvenc", "-preset", "p7", "-tune", "hq", "-rc", "vbr", "-cq", String(cq), "-b:v", "0", ...tail]);
    return "av1_nvenc";
  } catch (e) {
    console.log(`  the card's AV1 encoder failed (${String(e.message).split("\n").slice(-1)[0]}); SVT-AV1 on the CPU instead`);
    await run("ffmpeg", [...common, "-c:v", "libsvtav1", "-preset", "6", "-crf", String(cq), ...tail]);
    return "libsvtav1";
  }
}

async function main() {
  const o = args(process.argv.slice(2));
  const { width: W, height: H, fps } = o.picture;

  // the dev server, the track's mix and the queue
  try { await fetch(`${URL_BASE}/api/audio?track=${o.slug}`); } catch { throw new Error(`the rig's dev server is not up at ${URL_BASE} (npm run dev in rig/, or RIG_URL=<its address>)`); }
  const state = await getJson(`${URL_BASE}/api/player/state`).catch(() => null);
  if (state?.queue?.running && !o.anyway) throw new Error(`the player is importing (${state.queue.running}); the export and the analysis would share the card. Wait for it, or pass --anyway`);
  const paths = resolvePaths();
  if (!paths.workDir) throw new Error("no work dir: analysis/tracks.local.json is missing and REFRACT_WORK_DIR is not set");
  const track = new Library(paths).get(o.slug);
  if (!track) throw new Error(`no track "${o.slug}" in the library or the repo's maps/`);
  const mix = new Library(paths).mixOf(track);
  if (!mix) throw new Error(`${o.slug} has no decoded mix (mix.wav in ${track.entryDir ?? "its work dir entry"})`);

  const outs = outputFiles({ dir: path.join(paths.workDir, "exports"), slug: o.slug, view: o.view, picture: o.picture, codecs: o.codecs, seed: o.seed, level: o.level, from: o.from, to: o.to, out: o.out });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "refract-export-"));
  const h264 = path.join(tmp, "video.h264"), wav = path.join(tmp, "mix.wav"), muxed = path.join(tmp, "h264.mp4"), av1 = path.join(tmp, "av1.mp4");

  const { hook } = VIEWS[o.view];
  const url = `${URL_BASE}${VIEWS[o.view].url(o)}`;
  console.log(`export ${o.slug}${o.view === "drive" ? "'s night drive" : o.view === "game" ? `, a run of the game on ${o.level}` : ""}: ${videoName(o.picture)} (${W}x${H} at ${fps} fps), ${o.codecs}, seed ${o.seed ?? "the track's own"} -> ${[outs.h264, outs.av1].filter(Boolean).join(" and ")}`);
  try { console.log(`gpu: ${execFileSync("nvidia-smi", ["--query-gpu=name,utilization.gpu,clocks.sm,memory.used,memory.total", "--format=csv,noheader"], { encoding: "utf-8" }).trim()}`); } catch { /* no nvidia-smi */ }

  // the temp folder (the raw stream, the verified mix, the muxed file) goes when the export ends, unless --keep
  try {
    const stream = fs.createWriteStream(h264);
    const hash = crypto.createHash("sha256");
    let received = 0;
    const browser = await puppeteer.launch({
      executablePath: findBrowser(),
      headless: true,
      // a whole song's export is one long wait for the page (its own calls back say how it goes)
      protocolTimeout: 0,
      args: [
        "--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--enable-gpu-rasterization",
        "--disable-frame-rate-limit", "--disable-gpu-vsync", "--mute-audio",
        `--window-size=${W},${H}`, "--hide-scrollbars",
      ],
      defaultViewport: null,
    });
    let summary, songCopy = null;
    const t0 = Date.now();
    try {
      const page = await browser.newPage();
      // (a failed request is told by its address below; a track without album art has no /cover/<slug>.png, as the wall expects)
      page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !m.text().startsWith("Failed to load resource")) console.log(`[page ${m.type()}] ${m.text()}`); });
      page.on("response", (r) => { if (r.status() >= 400 && !/^\/(cover\/[a-z0-9-]+\.png|favicon\.ico)$/.test(new URL(r.url()).pathname)) console.log(`[page] ${r.status()} ${r.url()}`); });
      page.on("pageerror", (e) => console.log("[page error]", e.message));
      // the stream, in order, as the page sends it; the page waits for each batch to be written
      await page.exposeFunction("__exportChunks", (b64) => {
        const b = Buffer.from(b64, "base64");
        hash.update(b); received += b.length;
        return new Promise((resolve, reject) => stream.write(b, (e) => (e ? reject(e) : resolve(b.length))));
      });
      let lastLine = 0;
      await page.exposeFunction("__exportProgress", (p) => {
        const now = Date.now();
        if (now - lastLine < 5000 && p.frame < p.frames) return;
        lastLine = now;
        console.log(`  frame ${p.frame}/${p.frames} (${clock(p.t)} of the song), ${(p.frame / p.seconds).toFixed(1)} fps, ${(received / 1048576).toFixed(0)} MB so far`);
      });
      let settle;
      const done = new Promise((resolve, reject) => { settle = { resolve, reject }; });
      await page.exposeFunction("__exportDone", (s) => settle.resolve(s));
      await page.exposeFunction("__exportFailed", (e) => settle.reject(new Error(`the page's export failed: ${e}`)));

      await page.goto(url, { waitUntil: "load" });
      // (a page that cannot start says so: the concert's in its #fatal, the drive's in its #info line)
      await page.waitForFunction((h) => window[h]?.exportShow || document.getElementById("fatal")?.style.display === "flex" || document.getElementById("info")?.textContent?.startsWith("failed:"), { timeout: 180000 }, hook);
      const fatalText = await page.evaluate((h) => (window[h]?.exportShow ? null : (document.getElementById("fatal") ?? document.getElementById("info"))?.textContent), hook);
      if (fatalText) throw new Error(`the page failed to start:\n${fatalText}`);
      const ready = await page.evaluate((h, rate) => window[h].exportReady(rate), hook, fps);
      const sheet = await page.evaluate((h) => window[h].sheet, hook);
      console.log(`show ${sheet}: window ${ready.start.toFixed(3)}-${ready.end.toFixed(3)} s, ${ready.frames} frames at ${fps} fps, canvas ${ready.width}x${ready.height}`);
      // the game's sound first: the song handed to the page, and its mix taken back
      if (o.presses) {
        const song = path.join(tmp, "song.wav"), out = fs.createWriteStream(wav);
        songCopy = verifiedCopy(mix, song);
        await page.exposeFunction("__exportAudio", (b64) => new Promise((resolve, reject) => out.write(Buffer.from(b64, "base64"), (e) => (e ? reject(e) : resolve(true)))));
        const all = fs.readFileSync(song);
        for (let i = 0; i < all.length; i += 6 << 20) await page.evaluate((h, piece) => window[h].songIn(piece), hook, all.subarray(i, i + (6 << 20)).toString("base64"));
        const m = await page.evaluate((h, presses) => window[h].mixRun(presses), hook, o.presses);
        await new Promise((r) => out.end(r));
        if (fs.statSync(wav).size !== m.bytes) throw new Error(`the mix is ${fs.statSync(wav).size} bytes, ${m.bytes} were made`);
        console.log(`sound: the song with ${m.airs} cars passed close by and ${m.hits.length} crashes (${m.hits.map((t) => clock(t)).join(", ")})${m.out === null ? "" : `, the lights out at ${clock(m.out)}`}, peak ${m.peak.toFixed(2)}, turned down by ${m.down.toFixed(1)} dB there`);
      }
      const tLoop = Date.now();
      await page.evaluate((h, opts) => {
        window[h].exportShow(opts).then((s) => window.__exportDone(s), (e) => window.__exportFailed(String((e && e.stack) || e)));
      }, hook, { fps, bitrate: o.mbps * 1e6, ...(o.from !== null ? { from: o.from } : {}), ...(o.to !== null ? { to: o.to } : {}), ...(o.presses ? { presses: o.presses } : {}) });
      summary = await done;
      summary.wallSeconds = (Date.now() - tLoop) / 1000;
    } finally {
      await browser.close();
      await new Promise((r) => stream.end(r));
    }
    if (received !== summary.bytes) throw new Error(`the page encoded ${summary.bytes} bytes and ${received} arrived`);
    const sha256 = hash.digest("hex");
    console.log(`encoded ${summary.frames} frames (${summary.codec}, ${summary.acceleration}${summary.rateHint !== summary.fps ? ` told ${summary.rateHint} fps` : ""}, ${(summary.bitrate / 1e6).toFixed(1)} Mbit/s asked, ${(summary.bytes * 8 / summary.durationS / 1e6).toFixed(1)} given) in ${summary.seconds.toFixed(1)} s: ${summary.rate.toFixed(1)} frames a second, ${(summary.rate / summary.fps).toFixed(2)}x real time`);
    const per = (ms) => (ms / summary.frames).toFixed(2);
    console.log(`a frame: ${per(summary.timings.draw)} ms drawing, ${per(summary.timings.capture)} ms taking it to the encoder, ${per(summary.timings.encoder)} ms waiting on the encoder, ${per(summary.timings.sink)} ms on the stream's way out`);
    console.log(`stream sha256 ${sha256}`);

    // the mux: the video as it is, frame k at k/fps in the MP4's own timing (`-r` before the input: not the rate the
    // encoder wrote in the stream's header, 30 where it was told 30, see src/export.ts; players go by the MP4's timing,
    // and ffmpeg cannot rewrite that part of the header, its low-delay HRD flags), its level and colour set (streamTags),
    // the mix from the show's start (song time `start` is the video's 0), cut to the video
    const copy = songCopy ?? verifiedCopy(mix, wav);
    const start = summary.start, dur = summary.durationS, tagged = streamTags(summary);
    const align = start >= 0 ? `atrim=start=${start.toFixed(6)},asetpts=PTS-STARTPTS` : `adelay=delays=${(-start).toFixed(6)}s:all=1`;
    const note = `refract export: track=${o.slug} view=${o.view} seed=${o.seed ?? "own"} fps=${summary.fps} start=${start} end=${summary.end} frames=${summary.frames} stream_sha256=${sha256} mix_sha256=${copy.sha256}`;
    await run("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "h264", "-r", String(summary.fps), "-i", h264,
      "-i", wav,
      "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-bsf:v", tagged.bsf, ...tagged.tags,
      // (the audio cut to the video's length in its own filter: a `-t` on the file would stretch the last video frame)
      "-af", `${align},apad=whole_dur=${dur.toFixed(6)},atrim=end=${dur.toFixed(6)}`, "-c:a", "aac", "-b:a", "320k",
      "-metadata", `comment=${note}`, "-movflags", "+faststart", muxed,
    ]);
    const p = probe(muxed);
    const v = p.streams.find((s) => s.codec_type === "video"), a = p.streams.find((s) => s.codec_type === "audio");
    console.log(`muxed: video ${v.codec_name} ${v.profile} level ${v.level / 10} ${v.width}x${v.height} ${v.r_frame_rate} (${v.color_primaries}/${v.color_transfer}/${v.color_space}/${v.color_range}), ${v.nb_read_packets} frames, ${Number(v.duration).toFixed(3)} s; audio ${a.codec_name} ${a.sample_rate} Hz ${a.channels} ch, ${Number(a.duration).toFixed(3)} s; ${(Number(p.format.size) / 1048576).toFixed(0)} MB`);
    if (Number(v.nb_read_packets) !== summary.frames) throw new Error(`the MP4 has ${v.nb_read_packets} video frames, not ${summary.frames}`);
    const written = [];
    if (outs.h264) {
      if (!(await deliver(muxed, outs.h264))) { o.keep = true; throw new Error(`${outs.h264}: no read of the copy in three matched the file made (kept: ${muxed})`); }
      written.push(outs.h264);
      console.log(`wrote ${outs.h264}`);
    }

    // the AV1 copy, from the H.264 MP4 (its comment says so: the H.264 stream's hash as its master's, and the quality)
    if (outs.av1) {
      const tA = Date.now();
      console.log(`transcoding to AV1 (cq ${o.av1cq})...`);
      const encoderUsed = await transcodeAv1(muxed, av1, o.av1cq, summary, note.replace(" stream_sha256=", ` video=av1 av1_cq=${o.av1cq} master_sha256=`));
      const q = probe(av1), va = q.streams.find((s) => s.codec_type === "video");
      if (Number(va.nb_read_packets) !== summary.frames) throw new Error(`the AV1 copy has ${va.nb_read_packets} video frames, not ${summary.frames}`);
      const secs = (Date.now() - tA) / 1000;
      console.log(`AV1 (${encoderUsed}): ${va.width}x${va.height} ${va.r_frame_rate}, ${va.nb_read_packets} frames, ${(Number(q.format.size) * 8 / summary.durationS / 1e6).toFixed(1)} Mbit/s, ${(Number(q.format.size) / 1048576).toFixed(0)} MB (the H.264 ${(Number(p.format.size) / 1048576).toFixed(0)} MB), in ${secs.toFixed(0)} s (${(summary.durationS / secs).toFixed(1)}x real time)`);
      if (!(await deliver(av1, outs.av1))) { o.keep = true; throw new Error(`${outs.av1}: no read of the copy in three matched the file made (kept: ${av1})`); }
      written.push(outs.av1);
      console.log(`wrote ${outs.av1}`);
    }
    console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s in all`);
    console.log(JSON.stringify({ out: written, ...summary, sha256 }));
  } finally {
    if (o.keep) console.log(`kept: ${tmp}`); else fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e?.message ?? e); process.exit(1); });
