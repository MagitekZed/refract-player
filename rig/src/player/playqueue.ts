// The play queue: what plays now and what comes after it. A list of track ids in the order they were queued, a play
// order over it (the list's own, or a shuffle that keeps what is playing where it is), and the usual three ways to end
// it (stop, go round again, hold one track). No audio and no page here: the player asks it what is next.

export type Repeat = "off" | "all" | "one";

export interface QueueSaved { items: string[]; order: number[]; pos: number; shuffle: boolean; repeat: Repeat }

export class PlayQueue {
  /** the tracks as queued (a track may be on it twice) */
  items: string[] = [];
  /** places in `items`, in the order they play */
  private order: number[] = [];
  /** where in `order` the player is (-1: nothing) */
  private pos = -1;
  shuffle = false;
  repeat: Repeat = "off";
  private readonly rand: () => number;

  constructor(rand: () => number = Math.random) { this.rand = rand; }

  /** Replace the queue and stand on `start` (its place in `items`). */
  set(items: string[], start = 0): void {
    this.items = [...items];
    const at = items.length ? Math.max(0, Math.min(items.length - 1, start)) : -1;
    this.reorder(at);
  }

  /** The play order afresh, with `keep` (a place in `items`) the one being played: first in a shuffle, in its place otherwise. */
  private reorder(keep: number): void {
    const n = this.items.length;
    if (!n || keep < 0) { this.order = Array.from({ length: n }, (_, i) => i); this.pos = n && keep >= 0 ? 0 : -1; return; }
    if (!this.shuffle) { this.order = Array.from({ length: n }, (_, i) => i); this.pos = keep; return; }
    const rest = Array.from({ length: n }, (_, i) => i).filter((i) => i !== keep);
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    this.order = [keep, ...rest];
    this.pos = 0;
  }

  get length(): number { return this.items.length; }
  /** the place in `items` of what is playing (-1: nothing) */
  get index(): number { return this.pos >= 0 ? this.order[this.pos] ?? -1 : -1; }
  get current(): string | null { const i = this.index; return i >= 0 ? this.items[i] : null; }

  /** The tracks after the current one, in the order they will play (their places in `items` beside them). */
  upcoming(): { id: string; index: number }[] {
    if (this.pos < 0) return [];
    return this.order.slice(this.pos + 1).map((i) => ({ id: this.items[i], index: i }));
  }

  /** Step on. `ended`: the track finished by itself (so "repeat one" plays it again; a press of next always moves).
   *  Null: the queue is over (the player stops; the place stays on the last track). */
  next(ended = false): string | null {
    if (this.pos < 0) return null;
    if (ended && this.repeat === "one") return this.current;
    if (this.pos + 1 < this.order.length) { this.pos++; return this.current; }
    if (this.repeat === "off") return null;
    // round again: a shuffle is dealt anew, not starting with the track just heard where there is another
    if (this.shuffle && this.items.length > 1) {
      const last = this.index;
      this.reorder(last);
      const [first, ...rest] = this.order;
      this.order = [...rest, first];
    }
    this.pos = 0;
    return this.current;
  }

  /** Step back (the first track stays the first: the player rewinds it). */
  prev(): string | null {
    if (this.pos < 0) return null;
    if (this.pos > 0) this.pos--;
    else if (this.repeat === "all" && this.order.length > 1) this.pos = this.order.length - 1;
    return this.current;
  }

  /** Stand on a place in `items`. */
  jump(index: number): string | null {
    const p = this.order.indexOf(index);
    if (p < 0) return null;
    this.pos = p;
    return this.current;
  }

  /** Put tracks straight after the current one. */
  playNext(ids: string[]): void {
    if (!ids.length) return;
    if (this.pos < 0) { this.set(ids, 0); return; }
    const at = this.index + 1;
    this.items.splice(at, 0, ...ids);
    this.order = this.order.map((i) => (i >= at ? i + ids.length : i));
    this.order.splice(this.pos + 1, 0, ...ids.map((_, k) => at + k));
  }

  /** Put tracks at the end. */
  append(ids: string[]): void {
    if (!ids.length) return;
    if (this.pos < 0) { this.set(ids, 0); return; }
    const from = this.items.length;
    this.items.push(...ids);
    const added = ids.map((_, k) => from + k);
    if (this.shuffle) for (const a of added) this.order.splice(this.pos + 1 + Math.floor(this.rand() * (this.order.length - this.pos)), 0, a);
    else this.order.push(...added);
  }

  /** Take the track at a place in `items` off the queue. Returns whether it was the one playing. */
  removeAt(index: number): boolean {
    if (index < 0 || index >= this.items.length) return false;
    const was = this.index === index;
    const p = this.order.indexOf(index);
    this.items.splice(index, 1);
    this.order.splice(p, 1);
    this.order = this.order.map((i) => (i > index ? i - 1 : i));
    if (p < this.pos) this.pos--;
    else if (p === this.pos && this.pos >= this.order.length) this.pos = this.order.length - 1;
    return was;
  }

  /** Every track of this id off the queue (it left the library). Returns whether the one playing went. */
  drop(id: string): boolean {
    let was = false;
    for (let i = this.items.length - 1; i >= 0; i--) if (this.items[i] === id) was = this.removeAt(i) || was;
    return was;
  }

  /** Move an upcoming track to another place among the upcoming ones (0 is next). */
  moveUpcoming(from: number, to: number): void {
    const base = this.pos + 1, n = this.order.length - base;
    if (from < 0 || from >= n) return;
    const [x] = this.order.splice(base + from, 1);
    this.order.splice(base + Math.max(0, Math.min(n - 1, to)), 0, x);
  }

  /** Everything after the current track off the queue. */
  clearUpcoming(): void {
    if (this.pos < 0) { this.items = []; this.order = []; return; }
    const keep = this.order.slice(0, this.pos + 1);
    const sorted = [...keep].sort((a, b) => a - b);
    this.items = sorted.map((i) => this.items[i]);
    this.order = keep.map((i) => sorted.indexOf(i));
  }

  setShuffle(on: boolean): void {
    if (this.shuffle === on) return;
    this.shuffle = on;
    const keep = this.index;
    if (this.items.length) this.reorder(keep >= 0 ? keep : 0);
    if (keep < 0) this.pos = -1;
  }

  save(): QueueSaved { return { items: [...this.items], order: [...this.order], pos: this.pos, shuffle: this.shuffle, repeat: this.repeat }; }

  /** A saved queue back, where it is sound (every place named once); else as much of it as its list. */
  restore(s: Partial<QueueSaved> | null | undefined): void {
    if (!s || !Array.isArray(s.items)) return;
    this.items = s.items.filter((x): x is string => typeof x === "string");
    this.shuffle = !!s.shuffle;
    this.repeat = s.repeat === "all" || s.repeat === "one" ? s.repeat : "off";
    const n = this.items.length;
    const ok = Array.isArray(s.order) && s.order.length === n && new Set(s.order).size === n && s.order.every((i) => Number.isInteger(i) && i >= 0 && i < n);
    this.order = ok ? [...(s.order as number[])] : Array.from({ length: n }, (_, i) => i);
    this.pos = typeof s.pos === "number" && s.pos >= 0 && s.pos < n ? Math.floor(s.pos) : n ? 0 : -1;
  }
}

/** Seconds as m:ss (h:mm:ss from an hour). */
export function clock(s: number): string {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const t = Math.floor(s), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** A length of time in words, for an estimate: "under a minute", "about 7 min", "about 1 h 20 min". */
export function roughly(s: number): string {
  if (!(s > 0)) return "a moment";
  if (s < 50) return "under a minute";
  const m = Math.round(s / 60);
  if (m < 60) return `about ${m} min`;
  const h = Math.floor(m / 60), r = Math.round((m % 60) / 5) * 5;
  return r === 60 ? `about ${h + 1} h` : r ? `about ${h} h ${r} min` : `about ${h} h`;
}
