// The player on the rig's dev server: its HTTP face mounted ahead of the dev endpoints (it answers the rig page's
// own requests for a library track and passes everything else on). The service is the process's one (service.ts), so
// a config reload does not end a run.
import type { Plugin } from "vite";
import { sharedService } from "./service.ts";
import { playerMiddleware } from "./http.ts";

export function refractPlayer(): Plugin {
  return {
    name: "refract-player",
    configureServer(server) {
      try {
        server.middlewares.use(playerMiddleware(sharedService()));
      } catch (e) {
        // the rig page must come up whatever the library's files say
        const why = `The player did not start: ${(e as Error)?.message ?? e}. Its songs folder is the work_dir of analysis/tracks.local.json: is the drive there? Then start Refract again.`;
        server.config.logger.error(`[player] ${why}`);
        server.middlewares.use((req, res, next) => {
          if (!(req.url ?? "").startsWith("/api/player/")) return next();
          res.statusCode = 503; res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ error: why }));
        });
      }
    },
  };
}
