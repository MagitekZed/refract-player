// Who may ask this server for anything: the pages it serves itself, in a browser on this computer, and the programs of
// this computer. It has no login and it can do a lot (list the folders of every drive, add files, start the analysis),
// so without this any web page open in the same browser could use it too:
//   - a page of another site can send a POST here without being able to read the answer, and what was asked is done;
//   - a page whose name is pointed at 127.0.0.1 after it has loaded (DNS rebinding) can read the answers as well.
// Vite's own checks (its `allowedHosts` and its CORS rule) do not cover the player: what a plugin mounts in
// `configureServer` runs before them. So this is the first plugin of the configuration (vite.config.ts).
//
// What a browser says of a request cannot be written by the page that makes it: its Host, its Origin, and what kind of
// request it is (Sec-Fetch-*). A program that is no browser (the capture scripts, the tests) sends none but the Host.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

const HERE = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
/** The pages themselves (src/pages.ts): all that a link on another site may open. */
const PAGE = /^\/([a-z-]+\.html)?$/;
/** What no one here has a use for: Vite's way of opening a file of this computer in its editor. */
const NEVER = /^\/__open-in-editor\b/;

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] : v) ?? "";
/** An address of this computer itself. */
export const isLoopback = (a: string | undefined): boolean => !!a && (a === "::1" || /^(::ffff:)?127\./.test(a));

export interface Asked { method?: string; url?: string; from?: string; headers: Record<string, string | string[] | undefined> }

/** Why a request is turned down; null where it may go on. */
export function refusal(r: Asked): string | null {
  if (!isLoopback(r.from)) return "this server answers this computer alone";
  const host = one(r.headers.host), origin = one(r.headers.origin), site = one(r.headers["sec-fetch-site"]);
  if (!HERE.test(host)) return "this server is asked for by the name localhost alone";
  if (origin && origin.toLowerCase() !== `http://${host.toLowerCase()}`) return "asked by a page of another site";
  const path = (r.url ?? "").split("?")[0];
  if (NEVER.test(path)) return "not here";
  if (!site || site === "same-origin" || site === "none") return null;
  // a link to one of the pages is another matter: it opens the page as a page of its own (or, from another server of this
  // computer, in a frame), and hands nothing to the one it was on
  const into = one(r.headers["sec-fetch-dest"]);
  const opens = (r.method === "GET" || r.method === "HEAD") && one(r.headers["sec-fetch-mode"]) === "navigate" && (into === "document" || (into === "iframe" && site === "same-site"));
  return opens && PAGE.test(path) ? null : "asked by a page of another site";
}

export function guard(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const why = refusal({ method: req.method, url: req.url, from: req.socket.remoteAddress, headers: req.headers });
  if (!why) return next();
  res.statusCode = 403;
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.end(why);
}

export function refractGuard(): Plugin {
  return {
    name: "refract-guard",
    // (said by a plugin, it stands over `--host` on the command line: this computer alone, always)
    config: () => ({ server: { host: "localhost" } }),
    configureServer(server) { server.middlewares.use(guard); },
  };
}
