// Check an export (scripts/export.mjs) for sync, to the frame, over the whole song; and two exports for sameness.
//
//   node scripts/export-check.mjs <export.mp4> [--against <other.mp4>] [--mix <mix.wav>]
//
// 1. The file: every video frame k at exactly k/fps, the frame count the export drew, the audio from 0 and as long.
// 2. The audio in place: the MP4's audio against the track's decoded mix (the work dir's mix.wav, verified against the
//    hash the export wrote in the file's comment), cross-correlated at the start, the middle and the end: the lag must
//    be 0 samples, so the song's time `start` is the video's 0 throughout.
// 3. The picture on the music: the frames' brightness against the kick lane of the track's map (the show's own clock
//    for its flashes). For each kick at song time τ the first frame drawn at or after it is k = ceil((τ - start) fps);
//    the rise in brightness averaged over the kicks, frame by frame around k, must peak at k itself, in each third of
//    the song (a picture late or early by a frame peaks at k±1; a drift peaks at different places in the thirds).
// 4. The picture on the sound, as an eye would judge it (a kick's flash against the waveform), kick by kick: the flash's
//    frame (where the brightness rises most, near the kick) against the kick in the MP4's own audio (the steepest rise
//    of its low end, to the millisecond). The gap is two terms: the flash against the map's kick, which is the export's
//    (a frame shows its song time until the next, so 0 to 1 frame: the median must be in that frame, in every third),
//    and the map's kick against the sound, which is the analysis's (the same at play speed; reported). The whole gap's
//    median must be the same in every third to within a frame: no drift.
// With --against: whether the two files hold the same stream (the hashes the export wrote), and if not, how many
// decoded frames differ.
import { spawnSync, execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolvePaths } from "../server/paths.ts";
import { Library } from "../server/library.ts";

function args(argv) {
  const o = { file: null, against: null, mix: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--against") o.against = argv[++i];
    else if (a === "--mix") o.mix = argv[++i];
    else if (!o.file) o.file = a;
    else throw new Error(`one export at a time (got ${o.file} and ${a}); the second goes after --against`);
  }
  if (!o.file) throw new Error("usage: node scripts/export-check.mjs <export.mp4> [--against <other.mp4>] [--mix <mix.wav>]");
  return o;
}

function ff(argv) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", ...argv], { maxBuffer: 2 ** 31 });
  if (r.status !== 0) throw new Error(`ffmpeg ${argv.join(" ")}: ${String(r.stderr).trim()}`);
  return r.stdout;
}
const probe = (file, entries, extra = []) => JSON.parse(execFileSync("ffprobe", ["-v", "error", ...extra, "-show_entries", entries, "-of", "json", file], { encoding: "utf-8", maxBuffer: 1 << 28 }));

/** What the export wrote in the file's comment: `key=value` pairs. */
function exportTag(file) {
  const c = probe(file, "format_tags=comment").format?.tags?.comment ?? "";
  if (!c.startsWith("refract export:")) throw new Error(`${file} is not an export of scripts/export.mjs (no "refract export:" comment)`);
  return Object.fromEntries(c.slice("refract export:".length).trim().split(/\s+/).map((kv) => kv.split("=")));
}

const f32 = (buf) => new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength >> 2);

/** The mix, with the bytes two reads agree on and the hash the export recorded (the work dir's drive has misread). */
function readMix(file, want) {
  const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
  for (let i = 0; i < 6; i++) { const b = fs.readFileSync(file); if (!want || sha(b) === want) return b; }
  throw new Error(`${file}: no read in six matched the hash the export recorded (${want})`);
}

/** Best lag (in samples, within ±maxLag) of b against a: the shift s where a[i] ~ b[i + s]. */
function bestLag(a, b, maxLag) {
  let best = -Infinity, at = 0;
  for (let s = -maxLag; s <= maxLag; s++) {
    let sum = 0;
    const lo = Math.max(0, -s), hi = Math.min(a.length, b.length - s);
    for (let i = lo; i < hi; i++) sum += a[i] * b[i + s];
    if (sum > best) { best = sum; at = s; }
  }
  return at;
}

/** The rise of a series (its positive first difference), less its running mean over ±w (the slow swells of a passage). */
function rise(x, w = 15) {
  const d = new Float64Array(x.length);
  for (let i = 1; i < x.length; i++) d[i] = Math.max(0, x[i] - x[i - 1]);
  const out = new Float64Array(x.length);
  let acc = 0;
  for (let i = 0; i < x.length + w; i++) {
    if (i < x.length) acc += d[i];
    if (i - 2 * w - 1 >= 0) acc -= d[i - 2 * w - 1];
    const c = i - w;
    if (c >= 0 && c < x.length) out[c] = Math.max(0, d[c] - acc / (2 * w + 1));
  }
  return out;
}

async function main() {
  const o = args(process.argv.slice(2));
  const tag = exportTag(o.file);
  const fps = Number(tag.fps), start = Number(tag.start), frames = Number(tag.frames);
  console.log(`${path.basename(o.file)}: ${tag.track}, seed ${tag.seed}, ${fps} fps, song ${start}-${tag.end} s, ${frames} frames`);
  let failed = 0;
  const verdict = (ok, line) => { console.log(`${ok ? "ok  " : "FAIL"} ${line}`); if (!ok) failed++; };

  // 1. the file
  const pk = probe(o.file, "packet=pts_time,duration_time", ["-select_streams", "v"]).packets;
  const off = pk.reduce((m, p, k) => Math.max(m, Math.abs(Number(p.pts_time) - k / fps)), 0);
  const st = probe(o.file, "stream=codec_type,start_time,duration").streams;
  const v = st.find((s) => s.codec_type === "video"), a = st.find((s) => s.codec_type === "audio");
  verdict(pk.length === frames && off < 1e-4, `the file: ${pk.length} video frames (the export drew ${frames}), each at k/${fps} s to within ${(off * 1e6).toFixed(0)} us`);
  verdict(Math.abs(Number(a.start_time)) < 1e-4 && Math.abs(Number(v.start_time)) < 1e-4 && Math.abs(Number(a.duration) - frames / fps) < 2e-3 && Math.abs(Number(v.duration) - frames / fps) < 1e-4,
    `the streams: video ${Number(v.start_time).toFixed(4)}+${Number(v.duration).toFixed(4)} s, audio ${Number(a.start_time).toFixed(4)}+${Number(a.duration).toFixed(4)} s, for ${(frames / fps).toFixed(4)} s`);

  // 2. the audio in place against the mix
  const sr = 44100;
  const ours = f32(ff(["-i", o.file, "-map", "0:a:0", "-ac", "1", "-ar", String(sr), "-f", "f32le", "-"]));
  let mixFile = o.mix;
  if (!mixFile) {
    const paths = resolvePaths();
    const lib = new Library(paths), t = lib.get(tag.track);
    mixFile = t ? lib.mixOf(t) : null;
    if (!mixFile) throw new Error(`no mix.wav for ${tag.track}; pass --mix`);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "refract-check-"));
  const mixCopy = path.join(tmp, "mix.wav");
  fs.writeFileSync(mixCopy, readMix(mixFile, tag.mix_sha256));
  const mix = f32(ff(["-i", mixCopy, "-ac", "1", "-ar", String(sr), "-f", "f32le", "-"]));
  fs.rmSync(tmp, { recursive: true, force: true });
  const lags = [];
  for (const where of [0.1, 0.5, 0.9]) {
    const at = Math.floor(where * (ours.length - 2 * sr)), seg = ours.subarray(at, at + 2 * sr);
    const from = Math.round(at + start * sr) - 2205;      // the same place in the mix, ±50 ms around it
    lags.push(bestLag(seg, mix.subarray(from, from + 2 * sr + 4410), 2205) - 2205);
  }
  verdict(lags.every((l) => Math.abs(l) <= 1), `the audio in place: the MP4's audio against the mix at 10/50/90 % of the song, lag ${lags.join(" / ")} samples (at ${sr} Hz; 0 = song time ${start} s is the video's 0)`);

  // the frames' brightness (each frame's mean luma, at 64x36)
  const gray = ff(["-i", o.file, "-map", "0:v:0", "-vf", "scale=64:36:flags=area,format=gray", "-f", "rawvideo", "-"]);
  const px = 64 * 36, n = Math.floor(gray.length / px);
  const luma = new Float64Array(n);
  for (let k = 0; k < n; k++) { let s = 0; for (let i = 0; i < px; i++) s += gray[k * px + i]; luma[k] = s / px; }
  const lumaRise = rise(luma);

  // 3. the picture on the show's own clock: the kick lane of the map
  const repo = resolvePaths().repo;
  const mapFile = [path.join(repo, "maps", `${tag.track}.json`), path.join(resolvePaths().libraryMaps, `${tag.track}.json`)].find((p) => fs.existsSync(p));
  const kicks = (JSON.parse(fs.readFileSync(mapFile, "utf-8")).parts?.kick?.events ?? []).map((e) => e[0]).filter((t) => t >= start && t < Number(tag.end));
  const J = 3, thirds = [];
  for (let third = 0; third < 3; third++) {
    const lo = start + ((Number(tag.end) - start) * third) / 3, hi = start + ((Number(tag.end) - start) * (third + 1)) / 3;
    const avg = new Float64Array(2 * J + 1);
    let count = 0;
    for (const t of kicks) {
      if (t < lo || t >= hi) continue;
      const k = Math.ceil((t - start) * fps - 1e-9);
      if (k - J < 1 || k + J >= n) continue;
      for (let j = -J; j <= J; j++) avg[j + J] += lumaRise[k + j];
      count++;
    }
    let peak = 0;
    for (let j = 0; j < avg.length; j++) if (avg[j] > avg[peak]) peak = j;
    thirds.push({ count, peak: peak - J, profile: Array.from(avg, (x) => (count ? x / count : 0)) });
  }
  verdict(thirds.every((t) => t.count === 0 || t.peak === 0), `the picture on the kicks (the map's kick lane, ${kicks.length} kicks): the rise in brightness peaks at the kick's own frame +${thirds.map((t) => t.peak).join(" / +")} in the song's thirds (0 = in step)`);
  for (const [i, t] of thirds.entries()) console.log(`       third ${i + 1}: ${t.count} kicks, mean rise by frame ${t.profile.map((x, j) => `${j - J >= 0 ? "+" : ""}${j - J}: ${x.toFixed(2)}`).join("  ")}`);

  // 4. the picture on the sound: each kick in the MP4's own audio, to the millisecond, against its flash's frame
  // the low end (two one-pole low-passes at 200 Hz: the kick's body), its level in 2 ms windows a millisecond apart (dB)
  const lp = new Float64Array(ours.length), aLp = 1 - Math.exp((-2 * Math.PI * 200) / sr);
  for (let i = 0, y1 = 0, y2 = 0; i < ours.length; i++) { y1 += aLp * (ours[i] - y1); y2 += aLp * (y1 - y2); lp[i] = y2; }
  const ms = sr / 1000, level = new Float64Array(Math.floor(ours.length / ms));
  for (let m = 1; m < level.length; m++) { let e = 0; for (let i = Math.round((m - 1) * ms); i < Math.round((m + 1) * ms) && i < lp.length; i++) e += lp[i] * lp[i]; level[m] = 10 * Math.log10(1e-12 + e / (2 * ms)); }
  const frameMs = 1000 / fps, gaps = [[], [], []], ours4 = [[], [], []], maps = [[], [], []];
  for (const t of kicks) {
    const x = (t - start) * 1000;
    // the sound's onset: the steepest rise of the level within 30 ms of the map's kick
    let onset = -1, steepest = 0;
    for (let m = Math.max(3, Math.round(x - 30)); m <= Math.min(level.length - 4, Math.round(x + 30)); m++) { const slope = level[m + 3] - level[m - 3]; if (slope > steepest) { steepest = slope; onset = m; } }
    // the flash: the frame near the kick where the brightness rises most (none, where nothing rises)
    const k0 = Math.ceil((t - start) * fps - 1e-9);
    let kf = -1, most = 1;
    for (let k = Math.max(1, k0 - 3); k <= Math.min(n - 1, k0 + 3); k++) if (lumaRise[k] > most) { most = lumaRise[k]; kf = k; }
    if (onset < 0 || steepest < 6 || kf < 0) continue;
    const third = Math.min(2, Math.floor((3 * (t - start)) / (Number(tag.end) - start)));
    gaps[third].push(kf * frameMs - onset); ours4[third].push(kf * frameMs - x); maps[third].push(x - onset);
  }
  const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
  const sign = (m) => `${m >= 0 ? "+" : ""}${m.toFixed(1)}`;
  const med = gaps.map((g) => q(g, 0.5)), medOurs = ours4.map((g) => q(g, 0.5)), medMap = maps.map((g) => q(g, 0.5));
  const known = med.filter((m) => !Number.isNaN(m)), knownOurs = medOurs.filter((m) => !Number.isNaN(m));
  verdict(known.length > 0 && knownOurs.every((m) => m >= 0 && m < frameMs) && Math.max(...known) - Math.min(...known) < frameMs,
    `the picture on the sound (each kick's flash against the kick in the MP4's audio): median gap ${med.map(sign).join(" / ")} ms in the song's thirds = the flash after the map's kick ${medOurs.map(sign).join(" / ")} ms (the export's: within the frame, 0 to ${frameMs.toFixed(1)}) + the map's kick after the sound ${medMap.map(sign).join(" / ")} ms (the analysis's)`);
  for (const [i, g] of gaps.entries()) console.log(`       third ${i + 1}: ${g.length} kicks with a flash and a clear onset, the whole gap ${sign(q(g, 0.1))} to ${sign(q(g, 0.9))} ms (10th to 90th percentile)`);

  // determinism: two H.264 exports by the hash of the stream the page encoded; anything else (an AV1 copy, whose comment
  // carries its master's hash) frame by frame, decoded
  if (o.against) {
    const other = exportTag(o.against);
    if (tag.stream_sha256 && other.stream_sha256 && other.stream_sha256 === tag.stream_sha256) verdict(true, `the same stream as ${path.basename(o.against)}: sha256 ${tag.stream_sha256}`);
    else {
      const md5 = (f) => String(ff(["-i", f, "-map", "0:v:0", "-f", "framemd5", "-"])).split(/\r?\n/).filter((l) => l && !l.startsWith("#")).map((l) => l.split(",").pop().trim());
      const x = md5(o.file), y = md5(o.against);
      const differ = x.filter((h, k) => h !== y[k]).length + Math.abs(x.length - y.length);
      verdict(differ === 0, `${differ ? "not " : ""}the same frames as ${path.basename(o.against)}: ${differ} of ${Math.max(x.length, y.length)} decoded frames differ${tag.master_sha256 || other.master_sha256 ? ` (masters ${tag.master_sha256 ?? tag.stream_sha256} / ${other.master_sha256 ?? other.stream_sha256})` : ""}`);
    }
  }
  console.log(failed ? `${failed} check(s) failed` : "all checks pass");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e?.message ?? e); process.exit(1); });
