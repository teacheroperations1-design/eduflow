// Local QR generator — byte mode, versions 1–9, ECC level M.
// Full Reed–Solomon over GF(256), all 8 masks scored, BCH format/version info. No libraries.
// Output: crisp SVG data URI (print-safe). Max payload: 180 bytes (v9-M).

const ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22]; // index = version
const BLOCKS = [null,
  [[1, 16]], [[1, 28]], [[1, 44]], [[2, 32]], [[2, 43]],
  [[4, 27]], [[4, 31]], [[2, 38], [2, 39]], [[3, 36], [2, 37]]
];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];

/* ---------- GF(256), primitive poly 0x11D ---------- */
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for(let i = 0; i < 255; i++){ EXP[i] = x; LOG[x] = i; x <<= 1; if(x & 0x100) x ^= 0x11D; }
  for(let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];

function rsGenPoly(deg){
  let poly = [1];
  for(let i = 0; i < deg; i++){
    const next = new Array(poly.length + 1).fill(0);
    for(let j = 0; j < poly.length; j++){
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}
function rsRemainder(data, gen){
  const res = new Array(gen.length - 1).fill(0);
  for(const b of data){
    const factor = b ^ res[0];
    res.shift(); res.push(0);
    for(let i = 0; i < res.length; i++) res[i] ^= gfMul(gen[i + 1], factor);
  }
  return res;
}

/* ---------- data encoding ---------- */
const dataCW = v => BLOCKS[v].reduce((s, [n, d]) => s + n * d, 0);

function encodeData(bytes, version){
  const cap = dataCW(version) * 8;
  const bits = [];
  const push = (val, n) => { for(let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(0b0100, 4);            // byte mode
  push(bytes.length, 8);      // count (8 bits for v1–9)
  for(const b of bytes) push(b, 8);
  for(let i = 0; i < 4 && bits.length < cap; i++) bits.push(0); // terminator
  while(bits.length % 8) bits.push(0);
  const data = [];
  for(let i = 0; i < bits.length; i += 8){
    let b = 0;
    for(let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data.push(b);
  }
  const pads = [0xEC, 0x11];
  let pi = 0;
  while(data.length < dataCW(version)) data.push(pads[pi++ % 2]);
  return data;
}

function interleave(data, version){
  const eccLen = ECC_PER_BLOCK[version];
  const gen = rsGenPoly(eccLen);
  const blocks = [];
  let off = 0;
  for(const [count, dlen] of BLOCKS[version]){
    for(let i = 0; i < count; i++){
      const d = data.slice(off, off + dlen);
      off += dlen;
      blocks.push({ d, e: rsRemainder(d, gen) });
    }
  }
  const out = [];
  const maxD = Math.max(...blocks.map(b => b.d.length));
  for(let i = 0; i < maxD; i++) for(const b of blocks) if(i < b.d.length) out.push(b.d[i]);
  for(let i = 0; i < eccLen; i++) for(const b of blocks) out.push(b.e[i]);
  return out;
}

/* ---------- matrix ---------- */
function buildMatrix(codewords, version){
  const size = version * 4 + 17;
  const mod = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn  = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r, c, v) => { mod[r][c] = !!v; fn[r][c] = true; };
  const getBit = (x, i) => ((x >>> i) & 1) !== 0;

  // timing
  for(let i = 0; i < size; i++){ set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  // finders + separators
  for(const [cr, cc] of [[3, 3], [3, size - 4], [size - 4, 3]]){
    for(let dr = -4; dr <= 4; dr++) for(let dc = -4; dc <= 4; dc++){
      const r = cr + dr, c = cc + dc;
      if(r < 0 || r >= size || c < 0 || c >= size) continue;
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      set(r, c, dist !== 2 && dist !== 4);
    }
  }
  // alignment
  const centers = ALIGN[version];
  if(centers.length){
    const last = centers[centers.length - 1];
    for(const r of centers) for(const c of centers){
      if((r === 6 && c === 6) || (r === 6 && c === last) || (r === last && c === 6)) continue;
      for(let dr = -2; dr <= 2; dr++) for(let dc = -2; dc <= 2; dc++)
        set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
  }
  // version info (v7+)
  if(version >= 7){
    let rem = version;
    for(let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    const bits = (version << 12) | rem;
    for(let i = 0; i < 18; i++){
      const bit = getBit(bits, i);
      const a = size - 11 + (i % 3), b = Math.floor(i / 3);
      set(b, a, bit); set(a, b, bit);
    }
  }
  // format info (ECC M → format bits 00), drawn per mask
  const drawFormat = mask => {
    const data = mask; // (0 << 3) | mask
    let rem = data;
    for(let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    for(let i = 0; i <= 5; i++) set(i, 8, getBit(bits, i));
    set(7, 8, getBit(bits, 6)); set(8, 8, getBit(bits, 7)); set(8, 7, getBit(bits, 8));
    for(let i = 9; i < 15; i++) set(8, 14 - i, getBit(bits, i));
    for(let i = 0; i < 8; i++) set(8, size - 1 - i, getBit(bits, i));
    for(let i = 8; i < 15; i++) set(size - 15 + i, 8, getBit(bits, i));
    set(size - 8, 8, true); // always-dark module
  };
  drawFormat(0); // reserve format cells as function modules

  // data zigzag
  let i = 0;
  for(let right = size - 1; right >= 1; right -= 2){
    if(right === 6) right = 5;
    for(let vert = 0; vert < size; vert++){
      for(let j = 0; j < 2; j++){
        const c = right - j;
        const upward = ((right + 1) & 2) === 0;
        const r = upward ? size - 1 - vert : vert;
        if(!fn[r][c] && i < codewords.length * 8){
          mod[r][c] = getBit(codewords[i >>> 3], 7 - (i & 7));
          i++;
        }
      }
    }
  }

  // masking
  const maskFn = (m, x, y) => {
    switch(m){
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return (x * y) % 2 + (x * y) % 3 === 0;
      case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
      default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
    }
  };
  const applyMask = m => {
    for(let r = 0; r < size; r++) for(let c = 0; c < size; c++)
      if(!fn[r][c] && maskFn(m, c, r)) mod[r][c] = !mod[r][c];
  };

  const P1 = [1,0,1,1,1,0,1,0,0,0,0], P2 = [0,0,0,0,1,0,1,1,1,0,1];
  const linePenalty = line => {
    let s = 0, run = 1;
    for(let k = 1; k <= line.length; k++){
      if(k < line.length && line[k] === line[k - 1]) run++;
      else { if(run >= 5) s += 3 + (run - 5); run = 1; }
    }
    for(let k = 0; k + 11 <= line.length; k++){
      let m1 = true, m2 = true;
      for(let t = 0; t < 11; t++){
        const v = line[k + t] ? 1 : 0;
        if(v !== P1[t]) m1 = false;
        if(v !== P2[t]) m2 = false;
        if(!m1 && !m2) break;
      }
      if(m1) s += 40;
      if(m2) s += 40;
    }
    return s;
  };
  const penalty = () => {
    let s = 0, dark = 0;
    for(let r = 0; r < size; r++){
      s += linePenalty(mod[r]);
      for(let c = 0; c < size; c++) if(mod[r][c]) dark++;
    }
    for(let c = 0; c < size; c++){
      const col = [];
      for(let r = 0; r < size; r++) col.push(mod[r][c]);
      s += linePenalty(col);
    }
    for(let r = 0; r < size - 1; r++) for(let c = 0; c < size - 1; c++){
      const v = mod[r][c];
      if(v === mod[r][c + 1] && v === mod[r + 1][c] && v === mod[r + 1][c + 1]) s += 3;
    }
    s += Math.floor(Math.abs(dark * 100 / (size * size) - 50) / 5) * 10;
    return s;
  };

  let best = 0, bestScore = Infinity;
  for(let m = 0; m < 8; m++){
    applyMask(m); drawFormat(m);
    const s = penalty();
    if(s < bestScore){ bestScore = s; best = m; }
    applyMask(m); // undo (XOR)
  }
  applyMask(best); drawFormat(best);
  return mod;
}

/* ---------- public API ---------- */
const cache = new Map();
export function qrDataURI(text){
  const key = String(text ?? '');
  if(cache.has(key)) return cache.get(key);
  const bytes = new TextEncoder().encode(key);
  let version = 0;
  for(let v = 1; v <= 9; v++){
    if(12 + bytes.length * 8 <= dataCW(v) * 8){ version = v; break; }
  }
  if(!version) throw new Error('النص أطول من اللازم لرمز QR (الحد 180 بايت)');
  const matrix = buildMatrix(interleave(encodeData(bytes, version), version), version);
  const size = matrix.length, q = 4, dim = size + q * 2;
  let d = '';
  for(let r = 0; r < size; r++) for(let c = 0; c < size; c++)
    if(matrix[r][c]) d += `M${c + q} ${r + q}h1v1h-1z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="#ffffff"/><path d="${d}" fill="#0f172a"/></svg>`;
  const uri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  if(cache.size > 250) cache.clear();
  cache.set(key, uri);
  return uri;
}