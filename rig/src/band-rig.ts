// The band on its stage set as they play a song: each player's figure (src/figure-model.ts) posed by their part
// (src/performer.ts), a guitarist's or bassist's instrument in their hands, the singer's stand and the mic they carry,
// the drummer's physics body at the kit (src/drummer-physics.ts, src/kit-model.ts); all moved by the song's time. Shared
// by the band spike (rig/band.html, its studio lights) and the show (src/main.ts, the beams' own light: RigScene
// bandMaterials), so what the owner judges in the spike is what plays in the show.
import { Group, Mesh, CylinderGeometry, BoxGeometry, Vector3, Matrix4, type Material, type Object3D } from "three";
import { planOf, feelOf, bangAt, BODY, type V3, type Lanes, type Feel, type Pose } from "./drummer";
import { Body } from "./drummer-physics";
import { buildKit, poseKit, type KitModel } from "./kit-model";
import { buildFigure, type FigureMaterials, type Figure } from "./figure-model";
import { buildStage, MIC_STAND, type Band, type Role, type StageMaterials, type StageSet, type GearKind, type Gear } from "./stage";
import type { Capsule } from "./band-solids";
import type { FigurePose } from "./figure-model";
import { playerOf, playerPose, momentsOf, characterOf, levelOf, GUITAR, type Note, type Player, type PlayerPose, type Character } from "./performer";

/** What the band is drawn with: the set's materials (the kit, the stand), each role's clothes, the guitars. */
export interface BandMaterials {
  set: StageMaterials;
  figure: (role: Role) => FigureMaterials;
  guitar: (bass: boolean) => { body: Material; wood: Material; light: Material };
}
/** Each player's clothes: a shirt and its trousers, the hair (sRGB). */
export const CLOTHES: Record<Role, [number, number, number]> = {
  vocals: [0xd8d4cc, 0x1a1a22, 0x2a1a10], guitar: [0x1c1c22, 0x23262e, 0x101010], bass: [0x5a1a1e, 0x15161a, 0x3a2a18], keys: [0x2a3a52, 0x15161a, 0x101010],
  piano: [0x14141a, 0x14141a, 0x2a1a10], synth: [0x3a2a52, 0x15161a, 0x5a4a30], drums: [0x22232a, 0x15161a, 0x15161a], dj: [0x202024, 0x15161a, 0x101010],
};
/** The skin, the shoes, the sticks; a guitar's body (a bass's), its wood, its scratch plate (sRGB). */
export const BAND_COLOURS = { skin: 0x8a6a58, shoe: 0x0a0a0a, stick: 0xc9a46a, guitar: 0x7a1a12, bass: 0x0e0e12, wood: 0x3a2414, light: 0xcfc8b8 };
/** The set's pieces the band draws itself, as they move: leave these out of the set drawn still. */
export const MOVING: GearKind[] = ["kit", "guitar", "bass-guitar", "mic"];

/** A guitar (or a bass) to hold: its body's centre at the origin, its neck along +x, its face to +z. */
export function guitarModel(bass: boolean, m: { body: Material; wood: Material; light: Material }): Group {
  const g = new Group();
  const bout = (r: number, x: number) => { const s = new Mesh(new CylinderGeometry(r, r, 0.05, 24).rotateX(Math.PI / 2), m.body); s.position.x = x; g.add(s); };
  bout(bass ? 0.2 : 0.18, -0.06); bout(bass ? 0.16 : 0.135, 0.11);
  const scale = GUITAR.scale[bass ? "bass" : "guitar"];
  const neck = new Mesh(new BoxGeometry(scale + 0.06, bass ? 0.055 : 0.05, 0.025), m.wood); neck.position.set(GUITAR.joint + scale / 2 - 0.03, 0, 0.03); g.add(neck);
  const head = new Mesh(new BoxGeometry(0.17, 0.085, 0.02), m.wood); head.position.set(GUITAR.joint + scale + 0.08, 0, 0.03); g.add(head);
  const guard = new Mesh(new BoxGeometry(0.16, 0.1, 0.004), m.light); guard.position.set(-0.02, -0.05, 0.027); g.add(guard);
  g.matrixAutoUpdate = false;
  return g;
}

/** The slice of a song map the band reads: the parts' notes and the kit's events, the grid's beats, and what the
 *  drummer's feel reads (drummer.ts feelOf). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type BandMap = any;

/** The radii of a player's body as a laser beam meets it (metres; figure-model.ts draws a little slimmer limbs). */
export const BODY_R = { torso: 0.17, head: 0.12, arm: 0.055, forearm: 0.045, thigh: 0.085, shin: 0.06 };

interface Seat { role: Role; group: Group; figure: Figure; player: Player; guitar?: Group; stand?: Group; mic?: Object3D; /** its pose at the last update */ pose?: PlayerPose }

/** The band's players as the rig draws them, in the order it builds them: each member with a mark on the set, then
 *  the drummer, with the character the show's seed gives them (the arguments are the constructor's own: what it
 *  draws for a player is what this gives). For building the players' figures ahead of the band, a turn of the page
 *  each (src/main.ts). */
export function castOf(band: Band, set: StageSet, seed: number, opts: { slim?: boolean; kind?: { family: string | null; rock: boolean } | null } = {}): { role: Role; character: Character }[] {
  const cast: { role: Role; character: Character }[] = [];
  for (const m of band.members) if (set.marks[m.role] && m.role !== "drums") cast.push({ role: m.role, character: characterOf(seed, m.role, m.voice, { slim: opts.slim !== false, kind: opts.kind }) });
  if (set.marks.drums) cast.push({ role: "drums", character: characterOf(seed, "drums", undefined, { kind: opts.kind }) });
  return cast;
}

export class BandRig {
  readonly group = new Group();
  readonly seats: Seat[] = [];
  readonly feel: Feel;
  readonly drummer: { body: Body; figure: Figure; kit: KitModel; group: Group } | null = null;
  /** the drummer's pose at the last update (the spike flashes the drums by it) */
  drum: Pose | null = null;
  private readonly B = new Vector3(); private readonly X = new Vector3(); private readonly Y = new Vector3(); private readonly Z = new Vector3();
  private readonly M4 = new Matrix4(); private readonly A = new Vector3(); private readonly D = new Vector3(); private readonly UP = new Vector3(0, 1, 0);

  /** `seed`: the show's (each player's character); `slim` false: one build for all. */
  constructor(band: Band, set: StageSet, map: BandMap, seed: number, mats: BandMaterials, opts: { slim?: boolean; /** the kind of music (performer.ts MusicKind), for each player's cut */ kind?: { family: string | null; rock: boolean } | null; /** the kit to play (the show's rebuilt one, src/kit-detail.ts); the spike's own without */ kit?: () => KitModel; /** a guitar or a bass to hold, for the player at a mark (src/set-detail.ts guitarDetail: its frame as guitarModel's, its matrix the holder's to write); the spike's own without */ guitar?: (bass: boolean, at: V3) => Group; /** the singer's stand without its mic, about its own foot, and the mic they carry (src/set-pieces.ts standDetail, micDetail: along its y, `userData.len` long); the spike's own without */ stand?: (mic: Gear) => Group; mic?: () => Object3D; /** a player's own figure (the rebuilt one, src/figure-detail.ts), by their role and character, the drummer's too; null or none: the spike's capsules */ figure?: (role: Role, ch: Character) => Figure | null } = {}) {
    const notesOf = (lane: string): Note[] => (Array.isArray(map.parts?.[lane]?.notes) ? (map.parts[lane].notes as number[][]).filter((n) => n.length >= 3).map((n) => [n[0], n[1] ?? n[0], n[2], n[3] ?? 0.7] as Note) : []);
    const ev = (k: string) => (Array.isArray(map.parts?.[k]?.events) ? (map.parts[k].events as [number, number][]) : []);
    const lanes: Lanes = { kick: ev("kick"), snare: ev("snare"), hihat: ev("hihat"), toms: ev("toms"), cymbals: ev("cymbals") };
    this.feel = feelOf(map, lanes);
    const feel = this.feel;
    const beats: number[] = ((map.grid?.bars ?? []) as { beats?: number[] }[]).flatMap((b) => b.beats ?? []).sort((a, b) => a - b);
    // the voice's own stem's level through the song (the map's envelope): how far a singer's mouth opens on a note
    const voiceDb = map.envelopes?.db?.vocals, voiceLevel = Array.isArray(voiceDb) && voiceDb.length ? levelOf(voiceDb as (number | null)[], Number(map.envelopes?.hop_s) || 0.1) : undefined;
    const placeAt = (g: Group, mark: { at: V3; yaw: number }) => { g.position.set(mark.at[0], mark.at[1], mark.at[2]); g.rotation.y = mark.yaw; };
    for (const m of band.members) {
      const mark = set.marks[m.role];
      if (!mark || m.role === "drums") continue;
      const group = new Group(); placeAt(group, mark); this.group.add(group);
      // each player's character from the show's seed: how they move, their hair (the singer's by their voice), a slimmer
      // build for a woman's voice
      const ch = characterOf(seed, m.role, m.voice, { slim: opts.slim !== false, kind: opts.kind });
      const figure = opts.figure?.(m.role, ch) ?? buildFigure(mats.figure(m.role), { look: { hair: ch.hair, slim: ch.slim } }); group.add(figure.group);
      const seated = m.role === "piano" ? "bench" : set.items.some((g) => g.kind === "stool") && (m.role === "guitar" || m.role === "bass") ? "stool" : undefined;
      // (a part the transcriber split between two lanes: the player's notes are both lanes', rules/band.ts `also`)
      const part = m.also?.length ? [...notesOf(m.lane), ...m.also.flatMap(notesOf)].sort((a, b) => a[0] - b[0]) : notesOf(m.lane);
      const player = playerOf({ role: m.role, notes: part, beats, intensity: (t) => feel.at(t), bang: (t) => bangAt(feel, t), voice: m.sings ? notesOf("vocals") : undefined, level: voiceLevel, seat: seated, stand: MIC_STAND, character: ch, ...momentsOf(band, set.marks, m.role, seed) });
      const seat: Seat = { role: m.role, group, figure, player };
      if (m.role === "guitar" || m.role === "bass") { seat.guitar = opts.guitar ? opts.guitar(m.role === "bass", mark.at) : guitarModel(m.role === "bass", mats.guitar(m.role === "bass")); group.add(seat.guitar); }
      // the singer's mic stand, which the singer tips (the set's own, drawn here as one thing about its foot)
      const mic = set.items.find((g) => g.kind === "mic" && Math.hypot(g.at[0] - mark.at[0], g.at[2] - mark.at[2] - MIC_STAND) < 1e-6);
      if (m.role === "vocals" && mic) {
        const stand = opts.stand ? opts.stand(mic) : buildStage({ items: [{ ...mic, at: [0, 0, 0], bare: true }], marks: {}, band }, mats.set);
        const pivot = new Group(); pivot.position.set(0, 0, MIC_STAND); pivot.add(stand); group.add(pivot);
        seat.stand = pivot;
        // the mic itself, in its clip or in the singer's hand (the pose says where: performer.ts CROWD)
        seat.mic = opts.mic ? opts.mic() : new Mesh(new CylinderGeometry(1, 1, 1, 12), mats.set.cloth); group.add(seat.mic);
      }
      this.seats.push(seat);
    }
    // the drummer: the spike's physics body at the kit (its frame the kit's)
    const drumMark = set.marks.drums;
    if (drumMark) {
      const kitGroup = new Group(); placeAt(kitGroup, drumMark); this.group.add(kitGroup);
      const kit = opts.kit ? opts.kit() : buildKit(mats.set, { flash: true }); kitGroup.add(kit.group);
      const dch = characterOf(seed, "drums", undefined, { kind: opts.kind });
      const figure = opts.figure?.("drums", dch) ?? buildFigure(mats.figure("drums"), { stick: BODY.stick, look: { hair: dch.hair } }); kitGroup.add(figure.group);
      this.drummer = { body: new Body(planOf(lanes, feel)), figure, kit, group: kitGroup };
    }
  }

  /** Every player posed at the song's time t. */
  update(t: number): void {
    for (const s of this.seats) {
      const pose = playerPose(s.player, t);
      s.pose = pose;
      s.figure.draw(pose, t);
      if (s.stand) s.stand.rotation.x = pose.micTilt ?? 0;
      if (s.mic && pose.mic) {
        this.A.set(...pose.mic.back); this.D.set(...pose.mic.tip).sub(this.A);
        const l = this.D.length();
        s.mic.position.copy(this.A).addScaledVector(this.D, 0.5); s.mic.quaternion.setFromUnitVectors(this.UP, this.D.normalize()); const r = (s.mic.userData.r as number | undefined) ?? 0.022; s.mic.scale.set(r, l / ((s.mic.userData.len as number | undefined) ?? 1), r);
      }
      if (s.guitar && pose.guitar) {
        const g = pose.guitar;
        this.X.set(...g.u); this.Z.set(...g.f); this.Y.crossVectors(this.Z, this.X); this.B.set(...g.at);
        s.guitar.matrix.copy(this.M4.makeBasis(this.X, this.Y, this.Z).setPosition(this.B));
      }
    }
    if (this.drummer) {
      const p = this.drummer.body.at(t);
      this.drummer.figure.draw(p as unknown as FigurePose, t);
      poseKit(this.drummer.kit, p);
      this.drum = p;
    }
  }

  /** Where each player stood at the last update, in the stage's frame: their chest (halfway from the pelvis to the
   *  neck), the drummer's at the kit; what the band's spots follow (band-spots.ts). */
  where(out = new Map<Role, V3>()): Map<Role, V3> {
    const chest = (g: Group, p: { pelvis: V3; neck: V3 }): V3 => {
      const x = (p.pelvis[0] + p.neck[0]) / 2, y = (p.pelvis[1] + p.neck[1]) / 2, z = (p.pelvis[2] + p.neck[2]) / 2;
      const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
      return [g.position.x + x * c + z * s, g.position.y + y, g.position.z - x * s + z * c];
    };
    for (const s of this.seats) if (s.pose) out.set(s.role, chest(s.group, s.pose));
    if (this.drummer && this.drum) out.set("drums", chest(this.drummer.group, this.drum));
    return out;
  }

  /** Each player's body at the last update as capsules in the stage's frame (the torso, the head, the upper and lower
   *  arms and legs; the drummer at the kit): what a laser beam stops on (band-solids.ts). The same objects each frame. */
  bodies(): Capsule[] {
    let n = 0;
    const put = (g: Group, a: V3, b: V3, r: number) => {
      const c = (this.caps[n] ??= { a: [0, 0, 0], b: [0, 0, 0], r: 0 });
      const cs = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y);
      c.a[0] = g.position.x + a[0] * cs + a[2] * sn; c.a[1] = g.position.y + a[1]; c.a[2] = g.position.z - a[0] * sn + a[2] * cs;
      c.b[0] = g.position.x + b[0] * cs + b[2] * sn; c.b[1] = g.position.y + b[1]; c.b[2] = g.position.z - b[0] * sn + b[2] * cs;
      c.r = r; n++;
    };
    const body = (g: Group, p: FigurePose) => {
      put(g, p.pelvis, p.neck, BODY_R.torso); put(g, p.head, p.head, BODY_R.head);
      for (const h of ["left", "right"] as const) {
        const a = p.arm[h], l = p.leg[h];
        put(g, a.shoulder, a.elbow, BODY_R.arm); put(g, a.elbow, a.hand, BODY_R.forearm); put(g, l.hip, l.knee, BODY_R.thigh); put(g, l.knee, l.ankle, BODY_R.shin);
      }
    };
    for (const s of this.seats) if (s.pose) body(s.group, s.pose);
    if (this.drummer && this.drum) body(this.drummer.group, this.drum as unknown as FigurePose);
    this.caps.length = n;
    return this.caps;
  }
  private readonly caps: Capsule[] = [];

  /** A player's pose at t (null for one not on the stage). */
  poseOf(role: Role, t: number): PlayerPose | null {
    const s = this.seats.find((x) => x.role === role);
    return s ? playerPose(s.player, t) : null;
  }
}
