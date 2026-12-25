import { defineConfig, type Plugin } from "vite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readTracks, mixPath, folderOf, library, ownMix, listTracks } from "./data.ts";
import { readTextVerified } from "../rig/server/jsonfile.ts";
import { guard } from "../rig/server/guard.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const mapsDir = path.join(repo, "maps");

function readBody(req: any): Promise<string> {
  return new Promise((resolve, reject) => {
    let s = ""; req.setEncoding("utf-8");
    req.on("data", (c: string) => { s += c; if (s.length > 4_000_000) reject(new Error("too large")); });
    req.on("end", () => resolve(s)); req.on("error", reject);
  });
}

/** Serves /api/tracks (the eval set in ../maps and the owner's own songs from the player's library, data.ts),
 *  /maps/<name>.json (a track's map, eval sidecar and verdict file, from the folder the track is in), PUT
 *  /api/verdicts/<slug> (writes <slug>.verdicts.json beside the track's map: in the repo's maps/ for an eval track, in
 *  the library's for one of the owner's, so nothing of their music enters the repo) and /audio/<slug>.wav (the
 *  decoded mix in the gitignored work dir, with Range support so <audio> can seek). */
function refractData(): Plugin {
  return {
    name: "refract-data",
    configureServer(server) {
      // (who may ask at all: this computer's own pages and programs, as on the player's server)
      server.middlewares.use(guard);
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url || "").split("?")[0];
        const query = new URLSearchParams((req.url || "").split("?")[1] || "");
        if (url === "/api/tracks") {
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(listTracks(mapsDir, readTracks(repo))));
          return;
        }
        let m = url.match(/^\/api\/verdicts\/([a-z0-9-]+)$/);
        if (m && req.method === "PUT") {
          try {
            const body = JSON.parse(await readBody(req));
            if (body.slug !== m[1] || typeof body.lanes !== "object") { res.statusCode = 400; res.end("bad verdict file"); return; }
            const { dir, own } = folderOf(mapsDir, readTracks(repo), m[1]);
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, `${m[1]}.verdicts.json`), JSON.stringify(body, null, 2) + "\n", "utf-8");
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ ok: true, file: own ? path.join(dir, `${m[1]}.verdicts.json`) : `maps/${m[1]}.verdicts.json` }));
          } catch (e) { res.statusCode = 500; res.end(String(e)); }
          return;
        }
        m = url.match(/^\/maps\/([a-z0-9.-]+)\.json$/);
        if (m) {
          // (the track is the name up to its first dot: `one`, `one.eval`, `one.verdicts`)
          const { dir, own } = folderOf(mapsDir, readTracks(repo), m[1].split(".")[0]);
          const p = path.join(dir, `${m[1]}.json`);
          if (!fs.existsSync(p)) { res.statusCode = 404; res.end("no such file"); return; }
          res.setHeader("content-type", "application/json");
          res.setHeader("cache-control", "no-store");
          // (the library is on the work drive, whose uncached reads have come back damaged: read until two reads agree)
          if (own) res.end(readTextVerified(p));
          else fs.createReadStream(p).pipe(res);
          return;
        }
        m = url.match(/^\/audio\/([a-z0-9-]+)\.wav$/);
        if (m) {
          const cfg = readTracks(repo);
          if (!cfg) { res.statusCode = 500; res.end("analysis/tracks.local.json missing"); return; }
          const sha = query.get("sha"), slug = m[1];
          const mine = library(cfg).tracks.find((t) => t.slug === slug);
          const p = mixPath(cfg, slug, sha) ?? (mine ? ownMix(cfg, mine, sha) : null);
          if (!p) { res.statusCode = 404; res.end("mix.wav not found; run `refract analyze` / `refract run` for this track"); return; }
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
  plugins: [refractData()],
  // the cue lanes import the planner's cue types and beat grid straight from planner/src
  server: { open: false, fs: { allow: [repo] } },
});
