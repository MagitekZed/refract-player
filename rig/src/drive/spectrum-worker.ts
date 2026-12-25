// The song's spectrum off the page's thread (spectrum.ts): given the address of its audio, answers with its bars, or null
// where there is none to read.
import { spectrumOf, type Spectrum } from "./spectrum.ts";

const port = self as unknown as { onmessage: ((e: MessageEvent<string>) => void) | null; postMessage(m: Spectrum | null, t?: Transferable[]): void };
port.onmessage = async (e) => {
  let sp: Spectrum | null = null;
  try {
    const res = await fetch(e.data);
    if (res.ok) sp = spectrumOf(await res.arrayBuffer());
  } catch { /* no audio: no equalizer */ }
  port.postMessage(sp, sp ? [sp.level.buffer, sp.peak.buffer, sp.heard!.buffer] : []);
};
