// The planner's switches: what a generated show may be asked for without, each as a word: `&<word>=0` on the rig
// page's address and on GET /api/generate, `--no-<word>` on the planner's CLI (planner/src/rules/cli.ts says what each
// leaves out). One list for the three places that pass them on: the rig page (main.ts, from its own address), the dev
// server's endpoint for the repo's songs (vite.config.ts) and the player's for a library track (server/http.ts).
//
// Until 2026-11-18 each kept a list of its own: the player's server knew three of the fourteen there were, and the rig page did
// not pass on `holds`, so the player's compare button (player/main.ts COMPARE) wrote the same show both ways for every
// library track since the figures', and for every track on the holds'. planner-switches.test.ts holds the three to
// this list and the list to the planner's CLI.
export const PLANNER_SWITCHES = ["size", "line", "figures", "dials", "vocals", "rock", "arrivals", "fills", "beams", "licks", "steps", "cuts", "patterns", "shots", "holds", "drive", "travel", "returns", "reveal", "snap", "corners", "glimpses", "rests", "handover", "bandlight", "drums", "held", "singer", "ending", "burst", "singershot", "audience", "phones", "carry", "voiceline", "contour", "stepline", "phrases", "lean", "petals", "breath", "heard", "slide", "picking"] as const;
export type PlannerSwitch = (typeof PLANNER_SWITCHES)[number];

/** The planner CLI's arguments for the switches a request's query turns off. */
export const plannerArgs = (q: URLSearchParams): string[] => PLANNER_SWITCHES.filter((w) => q.get(w) === "0").map((w) => `--no-${w}`);

/** The switches a page's address turns off, as the words to pass on to /api/generate (`&size=0&holds=0`, or none). */
export const plannerQuery = (q: URLSearchParams): string => PLANNER_SWITCHES.filter((w) => q.get(w) === "0").map((w) => `&${w}=0`).join("");
