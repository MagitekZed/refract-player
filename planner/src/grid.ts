// A continuous beat coordinate over the map's bars, piecewise linear between the map's beat times.
// Shared by the planner (durations, lookahead) and the viewer (where a cue sits on the timeline).
import type { MapBar } from "./map.ts";

export class BeatGrid {
  /** beat boundary times over every bar that has beats, then the last bar's end */
  readonly times: number[] = [];
  private readonly barOfIndex: number[] = [];
  private readonly offset = new Map<number, number>();
  private readonly byIndex = new Map<number, MapBar>();

  constructor(bars: MapBar[]) {
    let lastEnd = 0;
    for (const b of bars) {
      if (!b.beats || !b.beats.length) continue;
      this.offset.set(b.i, this.times.length);
      this.byIndex.set(b.i, b);
      for (const t of b.beats) { this.times.push(t); this.barOfIndex.push(b.i); }
      lastEnd = b.end;
    }
    this.times.push(lastEnd);
    this.barOfIndex.push(-1);
  }

  has(bar: number): boolean { return this.byIndex.has(bar); }
  bar(i: number): MapBar {
    const b = this.byIndex.get(i);
    if (!b) throw new Error(`bar ${i} has no beats`);
    return b;
  }
  /** Seconds per beat in bar i (its length over its beat count). */
  beatSeconds(i: number): number {
    const b = this.bar(i);
    return (b.end - b.start) / b.beats.length;
  }
  /** Continuous beat coordinate of (bar, beat); beat is 1-based and may be fractional. */
  coord(bar: number, beat: number): number {
    const off = this.offset.get(bar);
    if (off === undefined) throw new Error(`bar ${bar} has no beats`);
    return off + (beat - 1);
  }
  timeOfCoord(x: number): number {
    const T = this.times;
    const last = T.length - 1;
    if (last < 1) return T[0] ?? 0;
    if (x <= 0) return T[0] + x * (T[1] - T[0]);
    if (x >= last) return T[last] + (x - last) * (T[last] - T[last - 1]);
    const k = Math.floor(x);
    return T[k] + (x - k) * (T[k + 1] - T[k]);
  }
  timeAt(bar: number, beat: number): number { return this.timeOfCoord(this.coord(bar, beat)); }
  coordOfTime(t: number): number {
    const T = this.times;
    const last = T.length - 1;
    if (last < 1) return 0;
    if (t <= T[0]) return (t - T[0]) / (T[1] - T[0]);
    if (t >= T[last]) return last - 1 + (t - T[last - 1]) / (T[last] - T[last - 1]);
    let lo = 0, hi = last;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
    return lo + (t - T[lo]) / (T[lo + 1] - T[lo]);
  }
  /** The bar and 1-based beat position (fractional) of a time, or null outside the gridded bars. */
  locate(t: number): { bar: number; beat: number } | null {
    const x = this.coordOfTime(t);
    const k = Math.floor(x);
    if (k < 0 || k >= this.barOfIndex.length - 1) return null;
    const bar = this.barOfIndex[k];
    if (bar < 0) return null;
    return { bar, beat: x - this.offset.get(bar)! + 1 };
  }
  /** (bar, beat) of a beat coordinate, or null when it falls outside the gridded bars. */
  locateCoord(x: number): { bar: number; beat: number } | null {
    const k = Math.floor(x);
    if (k < 0 || k >= this.barOfIndex.length - 1) return null;
    const bar = this.barOfIndex[k];
    if (bar < 0) return null;
    return { bar, beat: x - this.offset.get(bar)! + 1 };
  }
}
