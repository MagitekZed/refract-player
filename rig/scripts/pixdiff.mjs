// Pixel difference of two captures (8-bit PNGs as the page writes them), for proving a change is invisible:
//   node scripts/pixdiff.mjs spike/a.png spike/b.png [more pairs...]
// Prints, per pair, the max and mean absolute difference over all channels, how many pixels differ at all and
// by more than 1 LSB, and the mean of the two images (so a difference can be read against the signal). Exits 1
// if a pair differs in size. No dependencies: a minimal PNG decoder (8-bit RGB/RGBA, non-interlaced).
import fs from "node:fs";
import zlib from "node:zlib";

function decodePng(file) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error(`${file}: not a PNG`);
  let pos = 8, width = 0, height = 0, colorType = 0, bitDepth = 0, interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos); const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") { width = data.readUInt32BE(0); height = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; interlace = data[12]; }
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) throw new Error(`${file}: unsupported PNG (depth ${bitDepth}, colour type ${colorType}, interlace ${interlace})`);
  const ch = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * ch;
  const out = new Uint8Array(width * height * ch);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0, b = prev[x], c = x >= ch ? prev[x - ch] : 0;
      let v = line[x];
      switch (filter) {
        case 0: break;
        case 1: v += a; break;
        case 2: v += b; break;
        case 3: v += (a + b) >> 1; break;
        case 4: { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; break; }
        default: throw new Error(`${file}: bad filter ${filter} on row ${y}`);
      }
      cur[x] = v & 255;
    }
    prev = cur;
  }
  return { width, height, channels: ch, data: out };
}

function diff(fa, fb) {
  const a = decodePng(fa), b = decodePng(fb);
  if (a.width !== b.width || a.height !== b.height || a.channels !== b.channels) { console.error(`${fa} vs ${fb}: size mismatch ${a.width}x${a.height}x${a.channels} vs ${b.width}x${b.height}x${b.channels}`); process.exit(1); }
  const n = a.width * a.height, ch = a.channels, rgb = Math.min(ch, 3);
  let maxD = 0, sumD = 0, sumA = 0, sumB = 0, pxDiff = 0, pxDiff2 = 0;
  const hist = new Array(256).fill(0);
  for (let p = 0; p < n; p++) {
    let pm = 0;
    for (let c = 0; c < rgb; c++) {
      const i = p * ch + c;
      const d = Math.abs(a.data[i] - b.data[i]);
      sumD += d; sumA += a.data[i]; sumB += b.data[i];
      if (d > pm) pm = d;
    }
    hist[pm]++;
    if (pm > maxD) maxD = pm;
    if (pm > 0) pxDiff++;
    if (pm > 1) pxDiff2++;
  }
  const histStr = hist.map((v, d) => (v && d ? `${d}:${v}` : "")).filter(Boolean).join(" ");
  console.log(`${fa} vs ${fb}: ${a.width}x${a.height}; max diff ${maxD}/255, mean diff ${(sumD / (n * rgb)).toFixed(5)}/255; pixels differing ${pxDiff} (${(100 * pxDiff / n).toFixed(3)}%), by >1 LSB ${pxDiff2}; image means ${(sumA / (n * rgb)).toFixed(3)} / ${(sumB / (n * rgb)).toFixed(3)}${histStr ? `; histogram ${histStr}` : ""}`);
  return { maxD, meanD: sumD / (n * rgb), pxDiff, pxDiff2 };
}

const args = process.argv.slice(2);
if (args.length < 2 || args.length % 2) { console.error("usage: node scripts/pixdiff.mjs a.png b.png [c.png d.png ...]"); process.exit(2); }
for (let i = 0; i < args.length; i += 2) diff(args[i], args[i + 1]);
