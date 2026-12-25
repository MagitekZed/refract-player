// Starts Refract and opens it in the browser: `start.cmd` in the folder above runs this.
//
//   start.cmd                 on port 5191, or the next one that is free
//   start.cmd --port 5300     on another
//   start.cmd --no-open       without opening the browser
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), rig = path.join(root, "rig");
const stop = (why) => { console.error(`\n  ${why}\n`); process.exit(1); };
const args = process.argv.slice(2), valueOf = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

// (the planner's TypeScript is run by Node as it is, which 22.18 is the first to do unasked)
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 18)) stop(`Node.js ${process.versions.node} is too old for Refract: run setup.cmd, which installs a newer one.`);
if (!fs.existsSync(path.join(rig, "node_modules", "vite"))) stop("Refract is not set up yet: run setup.cmd first.");

/** The address opened in the browser; settled once that is under way (a process that ends before takes it along). */
const open = (url) => new Promise((done) => { if (args.includes("--no-open")) done(); else execFile("cmd", ["/c", "start", "", url], { windowsHide: true }, () => done()); });
/** Whether a port is free, on both of localhost's addresses. */
const isFree = async (port) => {
  for (const host of ["::1", "127.0.0.1"]) {
    const ok = await new Promise((done) => {
      const s = net.createServer();
      s.once("error", (e) => done(e.code === "EADDRNOTAVAIL" || e.code === "EAFNOSUPPORT"));
      s.listen(port, host, () => s.close(() => done(true)));
    });
    if (!ok) return false;
  }
  return true;
};
/** Whether it is this same copy of Refract that answers on a port. */
const isHere = async (port) => {
  try {
    const r = await fetch(`http://localhost:${port}/api/player/here`, { signal: AbortSignal.timeout(1500) });
    return r.ok && path.resolve((await r.json()).root ?? "").toLowerCase() === root.toLowerCase();
  } catch { return false; }
};

const asked = valueOf("--port");
if (args.includes("--port") && !(Number(asked) >= 1024 && Number(asked) <= 65535)) stop("--port wants a number from 1024 to 65535.");
let port = Number(asked ?? 5191);
for (let k = 0; !(await isFree(port)); k++) {
  if (await isHere(port)) { console.log(`\n  Refract is running already: http://localhost:${port}/\n`); await open(`http://localhost:${port}/`); process.exit(0); }
  if (asked) stop(`Port ${port} is in use by another program.`);
  if (k === 20) stop("No free port from 5191 to 5211: name one with start.cmd --port <number>.");
  port++;
}

process.chdir(rig);
const { createServer } = await import(pathToFileURL(path.join(rig, "node_modules", "vite", "dist", "node", "index.js")).href);
// (this computer alone: server/guard.ts turns everyone else down as well)
const server = await createServer({ root: rig, configFile: path.join(rig, "vite.config.ts"), logLevel: "warn", server: { port, strictPort: true, host: "localhost" } });
await server.listen();
const url = `http://localhost:${port}/`;
console.log(`\n  Refract is running: ${url}\n  Open it in Chrome or Edge. Keep this window open; close it, or press Ctrl+C, to stop.\n`);
await open(url);
