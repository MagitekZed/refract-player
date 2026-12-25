import { defineConfig, type Plugin } from "vite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { listShows, listGenerated, type ShowSheet } from "./src/shows";
import { coverPath } from "./src/cover-source";
import { redirectOf } from "./src/pages";
import { plannerArgs } from "./src/planner-switches";
import { refractPlayer } from "./server/vite-plugin";
import { refractGuard } from "./server/guard";
import { tracksConfig, type TracksConfig } from "./server/paths";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const spikeDir = path.join(here, "spike");
const cuesDir = path.join(here, "cues");

/** The largest picture /spike/shot takes (a 1440p PNG of the busiest frame is about 7 MB). */
const SHOT_LIMIT = 64 * 1024 * 1024;

/** The names in a folder; none where there is no such folder (a copy of the repo without the eval set). */
const filesIn = (dir: string): string[] => { try { return fs.readdirSync(dir); } catch { return []; } };

const readTracks = (): TracksConfig | null => tracksConfig(repo);

/** Dev-only endpoints:
 *  POST /spike/shot?name=<slug>  - body is a PNG; written to rig/spike/<slug>.png (1440p captures of the canvas).
 *  GET  /maps/<slug>.json        - a schema 1.0 song map from the repo's maps/ folder (the rig's beat grid), and
 *       /maps/<slug>.cues.json   - the planner's cue sheet for it; read from disk at request time, never bundled.
 *  GET  /api/shows                - the show picker's list (src/shows.ts): the rig/cues/ sheets made for the current
 *       show version whose track has a map and a decoded mix, with the titles from tracks.local.json.
 *       It lists every analysed track with a map and a decoded mix as `generated` too.
 *  GET  /api/generate?track=<slug>&seed=<n>[&<switch>=0 ...] - the planner's generated show for the track, less what the switches turn off (src/planner-switches.ts lists them: size, line, figures, dials, vocals, rock, arrivals, beams, licks, steps, cuts, patterns, shots, holds, drive, travel, returns, reveal, snap, corners, glimpses, carry, and the motion pass's) (planner/src/rules;
 *       `size=0`: without its size rules, rules/size.ts, the show as it was before them; `line=0`: a fast part as
 *       before 2026-11-12, every note a stab on its own beam; `figures=0`: the line without the figures; `dials=0`:
 *       without the dials' cues, the haze by its look and one grade for the song, as before 2026-11-15; `vocals=0`:
 *       without the vocal designs, rules/vocals.ts, a quiet song's choruses with their look's own lasers; `rock=0`:
 *       the song's class without the rock rule, reading/energy.ts, a rock song the score calls slow is slow), built
 *       on request by the current planner (`node planner/src/rules/cli.ts <slug> --stdout`), never committed; no
 *       seed: the track's own hash.
 *  GET  /api/palettes?track=<slug>&from=<n>&n=<count> - the palettes the generated shows draw for a run of seeds,
 *       the track's own first (`node planner/src/library/cli.ts palettes <slug> --stdout`; rig/palettes.html shows them).
 *  GET  /api/audio?track=<slug>  - whether the track's decoded mix exists in the gitignored work dir.
 *  GET  /audio/<slug>.wav        - that mix, with Range support so <audio> can seek (optional, for judging by ear).
 *  GET  /cover/<slug>.png        - the track's album art from the work dir (scripts/covers.ts puts it there), or 404.
 *  GET  /player.html, /?scene=... - a redirect to where the page is now: the player is the base URL and the rig page
 *       /rig.html since 2026-11-18 (src/pages.ts: redirectOf). */
function spikeEndpoints(): Plugin {
  return {
    name: "refract-spike-endpoints",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        // an address from before the player took the base URL (src/pages.ts): /player.html, and / asked as the rig page
        const moved = req.method === "GET" ? redirectOf(req.url || "") : null;
        if (moved) { res.statusCode = 302; res.setHeader("location", moved); res.end(); return; }
        const [url, query = ""] = (req.url || "").split("?");
        const mapMatch = url.match(/^\/maps\/([a-z0-9-]+(?:\.cues)?)\.json$/);
        if (mapMatch) {
          const file = path.join(repo, "maps", `${mapMatch[1]}.json`);
          if (!fs.existsSync(file)) {
            res.statusCode = 404;
            res.end(`no ${path.relative(repo, file).replace(/\\/g, "/")}${mapMatch[1].endsWith(".cues") ? ` (write it with: node planner/src/cli.ts ${mapMatch[1].replace(/\.cues$/, "")})` : ""}`);
            return;
          }
          res.setHeader("content-type", "application/json");
          res.setHeader("cache-control", "no-store");
          fs.createReadStream(file).pipe(res);
          return;
        }
        if (url === "/spike/shot" && req.method === "POST") {
          const name = (new URLSearchParams(query).get("name") || "shot").replace(/[^a-z0-9_-]/gi, "_");
          const chunks: Buffer[] = [];
          let n = 0;
          req.on("data", (c: Buffer) => { n += c.length; if (n <= SHOT_LIMIT) chunks.push(c); });
          req.on("end", () => {
            if (n > SHOT_LIMIT) { res.statusCode = 413; res.end("too large for a picture"); return; }
            fs.mkdirSync(spikeDir, { recursive: true });
            const file = path.join(spikeDir, `${name}.png`);
            fs.writeFileSync(file, Buffer.concat(chunks));
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ ok: true, file: path.relative(repo, file), bytes: fs.statSync(file).size }));
          });
          return;
        }
        if (url === "/api/track") {
          // the track's title for the wall's title card (analysis/tracks.local.json; the page falls back to the map's)
          const cfg = readTracks();
          const track = (new URLSearchParams(query).get("track") || "one").replace(/[^a-z0-9-]/gi, "");
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ title: cfg?.tracks?.[track]?.title ?? null }));
          return;
        }
        if (url === "/api/shows") {
          // read from disk at request time, so a sheet stamped or a track analysed since the page opened is listed
          const cfg = readTracks();
          const sheets: Record<string, ShowSheet> = {};
          for (const f of filesIn(cuesDir).filter((f) => f.endsWith(".json"))) {
            try { sheets[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(cuesDir, f), "utf-8")); } catch { /* a broken sheet is not a show */ }
          }
          const titles = Object.fromEntries(Object.entries(cfg?.tracks ?? {}).map(([k, v]) => [k, v.title]));
          const has = {
            map: (slug: string) => fs.existsSync(path.join(repo, "maps", `${slug}.json`)),
            audio: (slug: string) => !!cfg && fs.existsSync(path.join(cfg.work_dir, slug, "mix.wav")),
          };
          const list = listShows(sheets, has, titles);
          // every analysed track: a song map in maps/ (not a planner sheet, an evaluation or a reference lane)
          const analysed = filesIn(path.join(repo, "maps")).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).map((f) => f.slice(0, -5));
          list.generated = listGenerated(analysed, has, titles);
          res.setHeader("content-type", "application/json");
          res.setHeader("cache-control", "no-store");
          res.end(JSON.stringify(list));
          return;
        }
        if (url === "/api/generate") {
          // the planner writes the show now, with whatever the planner is at this moment (a child process, so an edit to
          // the planner needs no restart); deterministic, so the same track and seed give the same show
          const q = new URLSearchParams(query);
          const track = (q.get("track") || "").replace(/[^a-z0-9-]/gi, "");
          const seed = q.get("seed");
          if (!track || !fs.existsSync(path.join(repo, "maps", `${track}.json`))) { res.statusCode = 404; res.end(`no maps/${track}.json`); return; }
          const args = [path.join(repo, "planner", "src", "rules", "cli.ts"), track, "--stdout", ...(seed && /^\d+$/.test(seed) ? ["--seed", seed] : []), ...plannerArgs(q)];
          execFile(process.execPath, args, { cwd: path.join(repo, "planner"), maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
            if (err) { res.statusCode = 500; res.end(`the planner failed for ${track}: ${String(stderr || err.message).trim()}`); return; }
            res.setHeader("content-type", "application/json");
            res.setHeader("cache-control", "no-store");
            res.end(stdout);
          });
          return;
        }
        if (url === "/api/palettes") {
          // the current planner, as for /api/generate: an edit to the palette needs no restart
          const q = new URLSearchParams(query);
          const track = (q.get("track") || "").replace(/[^a-z0-9-]/gi, "");
          if (!track || !fs.existsSync(path.join(repo, "maps", `${track}.json`))) { res.statusCode = 404; res.end(`no maps/${track}.json`); return; }
          const num = (k: string) => { const v = q.get(k); return v && /^\d+$/.test(v) ? [`--${k}`, v] : []; };
          const args = [path.join(repo, "planner", "src", "library", "cli.ts"), "palettes", track, "--stdout", ...num("from"), ...num("n")];
          execFile(process.execPath, args, { cwd: path.join(repo, "planner"), maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
            if (err) { res.statusCode = 500; res.end(`the planner failed for ${track}: ${String(stderr || err.message).trim()}`); return; }
            res.setHeader("content-type", "application/json");
            res.setHeader("cache-control", "no-store");
            res.end(stdout);
          });
          return;
        }
        if (url === "/api/audio") {
          const cfg = readTracks();
          const track = (new URLSearchParams(query).get("track") || "one").replace(/[^a-z0-9-]/gi, "");
          const wav = cfg ? path.join(cfg.work_dir, track, "mix.wav") : "";
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ available: !!wav && fs.existsSync(wav) }));
          return;
        }
        // the track's album art, copied into the work dir by scripts/covers.ts (src/cover-source.ts); 404 where the track
        // has none, and the wall's cover programmes then fall back (never cached: the art may be extracted later)
        const cv = url.match(/^\/cover\/([a-z0-9-]+)\.png$/);
        if (cv) {
          const cfg = readTracks();
          const p = cfg ? coverPath(cfg.work_dir, cv[1]) : "";
          if (!p || !fs.existsSync(p)) { res.statusCode = 404; res.end("no cover.png"); return; }
          res.setHeader("content-type", "image/png");
          res.setHeader("cache-control", "no-store");
          fs.createReadStream(p).pipe(res);
          return;
        }
        const m = url.match(/^\/audio\/([a-z0-9-]+)\.wav$/);
        if (m) {
          const cfg = readTracks();
          if (!cfg) { res.statusCode = 404; res.end("analysis/tracks.local.json missing"); return; }
          const p = path.join(cfg.work_dir, m[1], "mix.wav");
          if (!fs.existsSync(p)) { res.statusCode = 404; res.end("mix.wav not found"); return; }
          const size = fs.statSync(p).size;
          const range = req.headers.range;
          res.setHeader("accept-ranges", "bytes");
          res.setHeader("content-type", "audio/wav");
          if (range) {
            const [s, e] = range.replace("bytes=", "").split("-");
            const start = parseInt(s, 10) || 0;
            const end = e ? Math.min(parseInt(e, 10), size - 1) : size - 1;
            res.statusCode = 206;
            res.setHeader("content-range", `bytes ${start}-${end}/${size}`);
            res.setHeader("content-length", end - start + 1);
            fs.createReadStream(p, { start, end }).pipe(res);
          } else {
            res.setHeader("content-length", size);
            fs.createReadStream(p).pipe(res);
          }
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  // who may ask at all, before everything else (server/guard.ts: this computer's own pages and programs); then
  // the player's endpoints (server/http.ts: the library, the import queue, the playlists, and the rig page's own
  // requests for a library track), then the dev endpoints above; index.html is the player's page, the base URL, and
  // rig.html the rig's own (src/pages.ts lists every page; the menu on each switches between them)
  plugins: [refractGuard(), refractPlayer(), spikeEndpoints()],
  server: { open: false },
});
