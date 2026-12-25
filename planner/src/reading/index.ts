// readSong(map): the song reading, the planner's first stage (docs/SHOW-LANGUAGE.md section 7, decided 2026-11-09).
// A pure, deterministic function of a schema 1.0 song map: no seed (nothing here is a choice), no I/O. It runs in
// Node (the planner, the scorer) and in the browser (the viewer draws it as lanes).
import type { BarReading, ReadableMap, Reading } from "./types.ts";
import { barFacts } from "./bars.ts";
import { songTempo, untrustedSpans } from "./trust.ts";
import { readVoice, voiceByBar } from "./voice.ts";
import { readLead } from "./lead.ts";
import { readHandovers, handLead } from "./handover.ts";
import { readTomGrooves } from "./drums.ts";
import { readEnergy } from "./energy.ts";
import { readSections } from "./sections.ts";
import { readLevels } from "./levels.ts";
import { readSignature } from "./signature.ts";
import { readSolos, readLicks, readFills } from "./solos.ts";
import { notesOf, percentile } from "./signal.ts";

export const READING_VERSION = "reading-0.1";

export function readSong(map: ReadableMap, opts: { /** false: the class without the rock rule (energy.ts) */ rock?: boolean; /** false: a long climb whole, its arrival with it (sections.ts `climbs`) */ arrivals?: boolean; /** false: no fills among the licks (solos.ts `readFills`) */ fills?: boolean; /** false: the lead never handed over (handover.ts) */ handover?: boolean; /** false: the singer over the drums before the band's arrival an intro (sections.ts `SINGER`) */ singer?: boolean; /** false: a climb into the band's landing read as before, the climax the last chorus however loud the finale (sections.ts `climbs`, rules/camera.ts `climaxOf`) */ ending?: boolean; /** false: every short voiceless stretch of a sung song a breakdown (sections.ts `BURST`) */ burst?: boolean } = {}): Reading {
  const facts = barFacts(map);
  const tempo = songTempo(map, facts);
  const untrusted = untrustedSpans(map, facts, tempo);
  const untrustedBar = facts.map((f) => untrusted.some((u) => f.start < u.end - 1e-6 && f.end > u.start + 1e-6));
  const voice = readVoice(map, facts);
  const voiceBar = voiceByBar(facts, voice);
  const lead = readLead(map, facts, voiceBar);
  const energy = readEnergy(map, facts, tempo, { rock: opts.rock });
  // the voice out through a bar: three quarters of it inside its gaps, or its stem 10 dB under the song's sung level
  // (a lane may keep a few bleed notes where the voice has gone: Sk8er Boi's guitar break)
  const sungDb = percentile(facts.filter((_, k) => voiceBar[k] === "sings").map((f) => f.vocalsDb), 0.5);
  const voiceOut = facts.map((f) => voice.lane !== null && (voice.gaps.reduce((a, g) => a + Math.max(0, Math.min(f.end, g.end) - Math.max(f.start, g.start)), 0) >= 0.75 * f.dur || (Number.isFinite(sungDb) && f.vocalsDb <= sungDb - 10)));
  const { sections, phrases, drops, builds, holes } = readSections(map, facts, { voice: voiceBar, voiceOut, vocals: voice.lane ? notesOf(map, "vocals") : [], labels: facts.map((f) => map.structure?.sections?.find((s) => f.i >= s.bar_start && f.i <= s.bar_end)?.label ?? ""), untrusted: untrustedBar, energy: energy.class, arrivals: opts.arrivals, singer: opts.singer, ending: opts.ending, burst: opts.burst });
  // the lead handed to another part where the voice is out, the lead stuck and that part moving (handover.ts)
  const handovers = opts.handover === false ? [] : readHandovers(map, facts, sections, voiceBar, lead.lane);
  if (handovers.length) lead.leads = handLead(lead.byBar, facts, voiceBar, handovers);
  const laneStates: Record<string, boolean[]> = {
    kit: facts.map((f) => f.kit),
    bass: facts.map((f) => (f.onsets.bass ?? 0) >= 2),
  };
  if (voice.lane) laneStates.voice = voiceBar.map((v) => v === "sings");
  if (lead.lane) laneStates.lead = lead.byBar.map((b) => b.lead !== "out");
  const levels = readLevels(map, facts, laneStates);
  // where the toms carry the groove (drums.ts)
  const toms = readTomGrooves(map, facts);
  const solos = readSolos(map, facts, { voiceOut, voice: voiceBar, sections });
  // (and the fills: short high lines in the voice's gaps, read as licks; `fills` false: the licks alone)
  const flurries = readLicks(map, facts, { voice: voiceBar, sections }, solos);
  const licks = opts.fills === false ? flurries : [...flurries, ...readFills(map, facts, { voice: voiceBar, sections }, [...solos, ...flurries])].sort((a, b) => a.start - b.start);
  const bars: BarReading[] = facts.map((f, k) => ({
    i: f.i, start: f.start, end: f.end, beats: f.beats,
    kit: f.kit, kick: f.kick, snare: f.snare, hats: f.hats, roll: r2(f.roll), strokes: Object.values(f.hits).reduce((a, x) => a + x, 0),
    voice: voiceBar[k], sung: r2(f.sung),
    lead: lead.byBar[k].lead, leads: lead.byBar[k].leads,
    density: r2(f.density), densityN: r2(f.densityN), voices: f.voices,
    lufs: r2(f.lufs), level: r2(f.level), slope: r2(f.slope),
    trusted: !untrustedBar[k],
  }));
  return {
    slug: map.track.slug, version: READING_VERSION, tempo: r2(tempo), energy, bars, untrusted, phrases, sections, drops, builds, holes,
    voice: { lane: voice.lane, gaps: voice.gaps.map((g) => ({ ...g, start: r3(g.start), end: r3(g.end), beats: r2(g.beats) })) },
    lead: { lane: lead.lane, ranked: lead.ranked, leads: lead.leads, ...(handovers.length ? { handovers: handovers.map((h) => ({ ...h, start: r3(h.start), end: r3(h.end) })) } : {}) }, solos: solos.map((s) => ({ ...s, start: r3(s.start), end: r3(s.end) })), licks: licks.map((s) => ({ ...s, start: r3(s.start), end: r3(s.end) })), levels, signature: readSignature(map, facts),
    ...(toms.length ? { drums: { toms: toms.map((t) => ({ ...t, start: r3(t.start), end: r3(t.end) })) } } : {}),
  };
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

export type { Reading, ReadableMap, BarReading, ReadSection, SectionFn, EnergyClass, Untrusted, LevelMoment, Span, Solo } from "./types.ts";
export { CLASSES, FUNCTIONS } from "./types.ts";
