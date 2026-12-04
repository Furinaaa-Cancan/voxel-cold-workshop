/**
 * Small, deterministic QR encoder for URL payloads.
 * Byte mode, error correction M, QR versions 1–6; no remote QR service.
 * A maximum of 100 UTF-8 bytes keeps the final miniature readable.
 */
type Matrix = boolean[][];
const RS_BLOCKS: [number, number][][] = [
  [], [[26, 16]], [[44, 28]], [[70, 44]],
  [[50, 32], [50, 32]], [[67, 43], [67, 43]],
  [[43, 27], [43, 27], [43, 27], [43, 27]]
];
const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34]];
const gfExp = new Uint8Array(512), gfLog = new Uint8Array(256);
let gf = 1;
for (let i = 0; i < 255; i++) {
  gfExp[i] = gf; gfLog[gf] = i; gf <<= 1; if (gf & 256) gf ^= 0x11d;
}
for (let i = 255; i < 512; i++) gfExp[i] = gfExp[i - 255];
function mul(a: number, b: number): number { return a && b ? gfExp[gfLog[a] + gfLog[b]] : 0; }
function remainder(data: number[], degree: number): number[] {
  let generator = [1];
  for (let i = 0; i < degree; i++) {
    const next = Array(generator.length + 1).fill(0);
    generator.forEach((v, j) => { next[j] ^= v; next[j + 1] ^= mul(v, gfExp[i]); });
    generator = next;
  }
  const out = [...data, ...Array(degree).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = out[i];
    if (lead) for (let j = 0; j < generator.length; j++) out[i + j] ^= mul(generator[j], lead);
  }
  return out.slice(data.length);
}
function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return (r * c) % 2 + (r * c) % 3 === 0;
    case 6: return ((r * c) % 2 + (r * c) % 3) % 2 === 0;
    default: return ((r + c) % 2 + (r * c) % 3) % 2 === 0;
  }
}
function score(m: Matrix): number {
  const n = m.length; let total = 0, dark = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      dark += +m[r][c];
      if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) total += 3;
    }
    for (let axis = 0; axis < 2; axis++) {
      const a = Array.from({ length: n }, (_, c) => +(axis ? m[c][r] : m[r][c]));
      let run = 1;
      for (let c = 1; c < n; c++) {
        if (a[c] === a[c - 1]) run++;
        else { if (run >= 5) total += run - 2; run = 1; }
      }
      if (run >= 5) total += run - 2;
      const s = a.join('');
      for (let c = 0; c <= n - 11; c++) if (s.slice(c, c + 11) === '10111010000' || s.slice(c, c + 11) === '00001011101') total += 40;
    }
  }
  return total + Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5) * 10;
}
export function encodeQR(text: string): Matrix {
  const bytes = [...new TextEncoder().encode(text)];
  if (bytes.length > 100) throw new Error('网址过长，请使用不超过 100 字节的短链接。');
  let version = 1;
  while (version <= 6 && 12 + bytes.length * 8 > RS_BLOCKS[version].reduce((s, b) => s + b[1], 0) * 8) version++;
  if (version > 6) throw new Error('网址过长。');
  const blocks = RS_BLOCKS[version], capacity = blocks.reduce((s, b) => s + b[1], 0) * 8;
  const bits: number[] = [];
  const put = (v: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach(b => put(b, 8));
  put(0, Math.min(4, capacity - bits.length)); while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  let pad = 0; while (data.length * 8 < capacity) data.push(pad++ % 2 ? 0x11 : 0xec);
  let offset = 0;
  const dc: number[][] = [], ec: number[][] = [];
  blocks.forEach(([total, count]) => { const d = data.slice(offset, offset += count); dc.push(d); ec.push(remainder(d, total - count)); });
  const words: number[] = [];
  for (let i = 0; i < Math.max(...dc.map(x => x.length)); i++) dc.forEach(d => { if (i < d.length) words.push(d[i]); });
  for (let i = 0; i < Math.max(...ec.map(x => x.length)); i++) ec.forEach(d => { if (i < d.length) words.push(d[i]); });
  const n = version * 4 + 17;
  const template: (boolean | null)[][] = Array.from({ length: n }, () => Array(n).fill(null));
  function finder(row: number, col: number): void {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      if (row + r < 0 || row + r >= n || col + c < 0 || col + c >= n) continue;
      template[row + r][col + c] = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6)) || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
    }
  }
  finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
  for (const r of ALIGN[version]) for (const c of ALIGN[version]) {
    if (template[r][c] !== null) continue;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) template[r + y][c + x] = Math.max(Math.abs(y), Math.abs(x)) !== 1;
  }
  for (let i = 8; i < n - 8; i++) { if (template[i][6] === null) template[i][6] = i % 2 === 0; if (template[6][i] === null) template[6][i] = i % 2 === 0; }
  let best: Matrix = [], bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const m = template.map(row => [...row]);
    // Format data: ECC M is binary 00, followed by the mask id.
    let format = mask << 10;
    for (let bit = 14; bit >= 10; bit--) if ((format >>> bit) & 1) format ^= 0x537 << (bit - 10);
    format = ((mask << 10) | format) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const val = !!((format >>> i) & 1);
      m[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i][8] = val;
      m[8][i < 8 ? n - i - 1 : i === 8 ? 7 : 15 - i - 1] = val;
    }
    m[n - 8][8] = true;
    let row = n - 1, direction = -1, bit = 7, wi = 0;
    for (let col = n - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      while (true) {
        for (let k = 0; k < 2; k++) if (m[row][col - k] === null) {
          let val = wi < words.length ? !!((words[wi] >>> bit) & 1) : false;
          if (maskBit(mask, row, col - k)) val = !val;
          m[row][col - k] = val;
          if (--bit < 0) { wi++; bit = 7; }
        }
        row += direction;
        if (row < 0 || row >= n) { row -= direction; direction *= -1; break; }
      }
    }
    const matrix = m as Matrix, penalty = score(matrix);
    if (penalty < bestScore) { bestScore = penalty; best = matrix; }
  }
  return best;
}
