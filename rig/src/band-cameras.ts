// The band's close shots (the owner, 2026-11-16: "closer up (but not super close up) shots of solo moments or drop
// moments or other times that we want to focus on the band for a few bars"): one camera preset a player, named
// `close-<role>` as the planner cuts to it (planner/src/rules/shots.ts), placed from the player's mark on the show's
// stage set (stage.ts stageSet), so it frames the player wherever the set puts them. A medium shot, the player from the
// knees up with the stage behind: the soloist from the house's side of their mark, three-quarter on (from outside for a
// guitar, a bass, keys or a synth: the mirror image on the audience's right), the singer from a little off the axis,
// the drummer from above and in front of the kit (a kit that stands to one side, a still song's beside its grand: from
// the stage's middle, the way it is turned), the DJ over the booth, a pianist (seated, turned across the stage) from
// the side they face. Proposed from the camera walkthrough's contact sheet, 2026-11-16, and greenlit ("lets go
// ahead and add all of those new shots").
//
// The house's own band angles (band-left, band-right, pit, reverse, wing-left, wing-right) are fixed in
// rig/scenes/house.json; these move with the set. Where the band is not drawn (`?band=0`) or a role has no mark, its
// close shot is the house's middle shot, so a sheet that cuts to it still has a picture.
import type { CameraPreset } from "./rig";
import type { StageSet, Role } from "./stage";

type V3 = [number, number, number];
/** Each shot by the player's mark: the camera's offset from the mark (x mirrored for a mark right of centre, `side`)
 *  and the point it looks at, above the mark, and its field of view (degrees). */
export const CLOSE: Record<Role, { pos: V3; look: V3; fov: number; side?: boolean }> = {
  vocals: { pos: [-1.9, 1.5, 5.1], look: [0, 1.25, 0], fov: 34 },
  guitar: { pos: [-2.4, 1.8, 4.7], look: [0.5, 1.1, 0.4], fov: 34, side: true },
  bass: { pos: [-2.4, 1.8, 4.7], look: [0.5, 1.1, 0.4], fov: 34, side: true },
  keys: { pos: [-2.4, 1.8, 4.7], look: [0.5, 1.1, 0.4], fov: 34, side: true },
  synth: { pos: [-2.4, 1.8, 4.7], look: [0.5, 1.1, 0.4], fov: 34, side: true },
  // (seated at the grand, turned across the stage toward its middle: from the side the pianist faces)
  piano: { pos: [2.6, 1.6, 3.9], look: [0, 0.95, 0], fov: 34, side: true },
  // (the mirror image for a kit right of the middle puts the camera on the middle's side of it)
  drums: { pos: [2.8, 2.7, 5.5], look: [0, 0.8, 0], fov: 40, side: true },
  dj: { pos: [3.6, 3.0, 8.1], look: [0, 1.3, 0], fov: 32 },
};
export const CLOSE_ROLES = Object.keys(CLOSE) as Role[];

/** The close shots for a stage set: `close-<role>` for every role, from the role's mark where the set has one, else
 *  `fallback` (the house's middle shot). */
export function closeCameras(set: StageSet | null, fallback: CameraPreset): Record<string, CameraPreset> {
  const out: Record<string, CameraPreset> = {};
  for (const role of CLOSE_ROLES) {
    const mark = set?.marks[role];
    if (!mark) { out[`close-${role}`] = { pos: [...fallback.pos], look: [...fallback.look], fov: fallback.fov }; continue; }
    const c = CLOSE[role], [x, y, z] = mark.at;
    // the mirror image for a mark right of the stage's middle (the audience's right): the camera on that side
    const m = c.side && x > 0.5 ? -1 : 1;
    out[`close-${role}`] = { pos: [x + m * c.pos[0], y + c.pos[1], z + c.pos[2]], look: [x + m * c.look[0], y + c.look[1], z + c.look[2]], fov: c.fov };
  }
  return out;
}
