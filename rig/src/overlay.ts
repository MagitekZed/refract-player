// Frame-time overlay: CPU frame interval (requestAnimationFrame deltas) and GPU pass times from WebGPU
// timestamp queries (render passes and compute passes, summed per frame). The 5-second bench collects
// both and reports averages and percentiles; the acceptance test reads the GPU total against 16.7 ms.

export interface BenchResult {
  frames: number; seconds: number; fps: number;
  cpuAvgMs: number; cpuP95Ms: number; cpuMaxMs: number;
  gpuRenderAvgMs: number; gpuComputeAvgMs: number; gpuTotalAvgMs: number; gpuTotalP95Ms: number;
  gpuAvailable: boolean;
}

export class Stats {
  private cpu: number[] = [];
  private gpuR: number[] = [];
  private gpuC: number[] = [];
  private last = performance.now();
  private benchStart = 0; private benchDur = 0; private benchCpu: number[] = []; private benchR: number[] = []; private benchC: number[] = [];
  benching = false;
  lastBench: BenchResult | null = null;
  onBenchDone: ((r: BenchResult) => void) | null = null;
  gpuAvailable = false;
  jsUpdate = 0; jsRender = 0;

  /** JavaScript time of the per-frame update and of the render submission (exponential average). */
  js(updateMs: number, renderMs: number): void { this.jsUpdate += (updateMs - this.jsUpdate) * 0.1; this.jsRender += (renderMs - this.jsRender) * 0.1; }

  /** Call once per frame with the latest resolved GPU timestamps (ms). */
  frame(gpuRenderMs: number, gpuComputeMs: number): void {
    const now = performance.now();
    const dt = now - this.last;
    this.last = now;
    this.cpu.push(dt); this.gpuR.push(gpuRenderMs); this.gpuC.push(gpuComputeMs);
    if (this.cpu.length > 120) { this.cpu.shift(); this.gpuR.shift(); this.gpuC.shift(); }
    if (this.benching) {
      this.benchCpu.push(dt); this.benchR.push(gpuRenderMs); this.benchC.push(gpuComputeMs);
      if (now - this.benchStart >= this.benchDur) this.finishBench();
    }
  }

  /** A frame offered and not drawn (a paused show at rest, pace.ts): the time until the next frame that is drawn is
   *  the rest's, not a frame's, and is kept out of the averages. */
  idle(): void { this.last = performance.now(); }

  startBench(ms = 5000): void {
    this.benching = true; this.benchStart = performance.now(); this.benchDur = ms;
    this.benchCpu = []; this.benchR = []; this.benchC = [];
  }

  private finishBench(): void {
    this.benching = false;
    const cpu = this.benchCpu.slice(1);
    const totals = this.benchR.map((r, i) => r + this.benchC[i]);
    const avg = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
    const pct = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
    const seconds = cpu.reduce((s, v) => s + v, 0) / 1000;
    const r: BenchResult = {
      frames: cpu.length, seconds, fps: cpu.length / seconds,
      cpuAvgMs: avg(cpu), cpuP95Ms: pct(cpu, 0.95), cpuMaxMs: Math.max(...cpu),
      gpuRenderAvgMs: avg(this.benchR), gpuComputeAvgMs: avg(this.benchC), gpuTotalAvgMs: avg(totals), gpuTotalP95Ms: pct(totals, 0.95),
      gpuAvailable: this.gpuAvailable,
    };
    this.lastBench = r;
    (window as unknown as { __bench: BenchResult }).__bench = r;
    console.log("[bench]", JSON.stringify(r));
    this.onBenchDone?.(r);
  }

  private avg(a: number[]): number { return a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0; }
  frameMs(): number { return this.avg(this.cpu); }
  /** Rolling GPU pass time (ms) over the same frames; the bench waits for it to hold before timing a row. */
  gpuMs(): number { return this.avg(this.gpuR) + this.avg(this.gpuC); }
  reset(): void { this.cpu = []; this.gpuR = []; this.gpuC = []; this.last = performance.now(); }

  text(): string {
    const cpu = this.avg(this.cpu);
    const worst = this.cpu.length ? Math.max(...this.cpu) : 0;
    const gr = this.avg(this.gpuR), gc = this.avg(this.gpuC);
    const gpu = this.gpuAvailable ? `gpu ${(gr + gc).toFixed(2)} ms (render ${gr.toFixed(2)} + compute ${gc.toFixed(2)})` : "gpu timestamps unavailable";
    let s = `frame ${cpu.toFixed(2)} ms avg, worst ${worst.toFixed(1)} ms (${(1000 / cpu).toFixed(0)} fps); js update ${this.jsUpdate.toFixed(2)} + submit ${this.jsRender.toFixed(2)} ms
${gpu}`;
    if (this.benching) s += `\nbench running...`;
    else if (this.lastBench) {
      const b = this.lastBench;
      s += `\nbench ${b.frames} f / ${b.seconds.toFixed(1)} s: ${b.fps.toFixed(1)} fps; cpu ${b.cpuAvgMs.toFixed(2)} avg / ${b.cpuP95Ms.toFixed(2)} p95 / ${b.cpuMaxMs.toFixed(1)} max; gpu ${b.gpuTotalAvgMs.toFixed(2)} avg / ${b.gpuTotalP95Ms.toFixed(2)} p95 (render ${b.gpuRenderAvgMs.toFixed(2)}, compute ${b.gpuComputeAvgMs.toFixed(2)})`;
    }
    return s;
  }
}
