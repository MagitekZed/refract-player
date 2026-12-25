// The room feed (the DJ booth's screen, its "room feed" look; the owner, 2026-11-16: "all of them in rotation, measure the
// room feed first"): the room as the stage sees it, rendered small each frame into a target the booth's LED screen
// shows. A camera over the kit looking out at the crowd (the house's `reverse` shot), the scene as drawn (the crowd, the
// rig's light on it, the band's backs) and, where asked, the lasers' cores; no haze (the froxel pass is the main
// camera's own). A prototype first, to measure: `?roomfeed=1` the scene alone, `?roomfeed=2` the lasers too.
import { PerspectiveCamera, RenderTarget, Vector3, type Scene } from "three";

/** The feed's size in LEDs (the booth's 2.3 x 0.85 m face at about 40 a metre) and how far the camera sees. */
export const FEED = { w: 96, h: 36, near: 0.5, far: 120 };

/** What the feed renders with: the page's renderer (setRenderTarget, render, autoClear). */
interface Renderer { setRenderTarget(t: RenderTarget | null): void; render(scene: Scene, camera: PerspectiveCamera): unknown; autoClear: boolean }

export class RoomFeed {
  readonly target = new RenderTarget(FEED.w, FEED.h);
  readonly camera: PerspectiveCamera;
  /** frames drawn (every `every`th frame of the page's) */
  drawn = 0;
  private n = 0;

  /** `at`: the camera's place and the point it looks at, and its field of view (degrees). */
  constructor(at: { pos: readonly number[]; look: readonly number[]; fov?: number }, readonly every = 1) {
    this.camera = new PerspectiveCamera(at.fov ?? 62, FEED.w / FEED.h, FEED.near, FEED.far);
    this.camera.position.set(at.pos[0], at.pos[1], at.pos[2]);
    this.camera.lookAt(new Vector3(at.look[0], at.look[1], at.look[2]));
    this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld();
  }

  /** Draw the feed this frame (every `every`th call): the first scene cleared, the rest over it. */
  render(renderer: Renderer, scenes: Scene[]): void {
    if (this.n++ % this.every !== 0) return;
    const clear = renderer.autoClear;
    renderer.setRenderTarget(this.target);
    scenes.forEach((s, k) => { renderer.autoClear = k === 0; renderer.render(s, this.camera); });
    renderer.autoClear = clear;
    renderer.setRenderTarget(null);
    this.drawn++;
  }
}
