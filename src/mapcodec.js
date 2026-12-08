// The map file format (assets/toronto.map): any JSON value packed into columns, so the 32 MB of map JSON loads as a few MB
// and decodes much faster than JSON.parse. Lossless: unpack(pack(v)) gives back exactly what JSON.parse(JSON.stringify(v))
// would, key order included. No page code, so it is unit-tested (node --test tests/) and used by tools/build-map.mjs.
//
// Every value at the same place in the tree (all the vols' heights, all their outlines' x) goes into one column:
//   numbers   scaled to integers (x1, x10, x100 or x1000, the fewest that keep every value exact), stored as the
//             difference from the one before, zigzag varints. A column that can't be scaled is stored as float64.
//   strings   indices into one string table, most used first
//   arrays    their lengths, then a column of all their elements; arrays that all have the same short length
//             (points [x, z]) are split into one column per position instead, so the xs and the zs each delta well
//   objects   each object's key pattern (which keys, in its order) when they differ, then a column for each key
//   mixed     a tag per value, then a column for each kind
// The schema (what each column is) and the string table are JSON in the header; the columns follow as one byte stream
// read back in the order they were written. The file is gzipped (DecompressionStream in the page, zlib in node).
//
// file: 'TMAP' | u32 header length | header JSON (utf-8) | column bytes

const MAGIC = 0x50414d54; // 'TMAP' little-endian
const SCALES = [1, 10, 100, 1000];
const TUPLE_MAX = 4;

const kindOf = v => v === null ? 'z' : Array.isArray(v) ? 'a' : typeof v === 'object' ? 'o' : typeof v === 'number' ? 'n' : typeof v === 'string' ? 's' : typeof v === 'boolean' ? 'b' : null;

class Writer {
  constructor() { this.buf = new Uint8Array(1 << 20); this.n = 0; }
  room(k) { if (this.n + k <= this.buf.length) return; let L = this.buf.length * 2; while (L < this.n + k) L *= 2; const b = new Uint8Array(L); b.set(this.buf.subarray(0, this.n)); this.buf = b; }
  uint(v) { this.room(8); while (v >= 128) { this.buf[this.n++] = (v % 128) | 128; v = Math.floor(v / 128); } this.buf[this.n++] = v; } // arithmetic, so safe up to 2^53
  int(v) { this.uint(v >= 0 ? v * 2 : -v * 2 - 1); }
  f64(v) { this.room(8); new DataView(this.buf.buffer).setFloat64(this.n, v, true); this.n += 8; }
  bytes() { return this.buf.subarray(0, this.n); }
}

// the smallest scale that keeps every number exact as an integer (null: store float64)
function scaleOf(vals) {
  for (const s of SCALES) {
    let ok = true;
    for (const v of vals) { const i = Math.round(v * s); if (i / s !== v || !Number.isSafeInteger(i) || Math.abs(i) > 2 ** 50) { ok = false; break; } }
    if (ok) return s;
  }
  return null;
}

function encodeCol(vals, w, strs) {
  if (!vals.length) return { t: 'e' };
  const kinds = new Set(vals.map(kindOf));
  if (kinds.has(null)) throw new Error('mapcodec: not a JSON value: ' + vals.find(v => kindOf(v) === null));
  if (kinds.size > 1) { // a tag per value (b splits into true/false), then a column for each kind
    const tags = [...kinds].flatMap(k => k === 'b' ? ['t', 'f'] : [k]), by = {};
    const tagOf = v => { const k = kindOf(v); return k === 'b' ? (v ? 't' : 'f') : k; };
    for (const v of vals) { const t = tagOf(v); w.uint(tags.indexOf(t)); (by[t] ||= []).push(v); }
    return { t: 'm', tags, c: tags.map(t => by[t] && t !== 't' && t !== 'f' && t !== 'z' ? encodeCol(by[t], w, strs) : null) };
  }
  const k = [...kinds][0];
  if (k === 'z') return { t: 'z' };
  if (k === 'b') { for (const v of vals) w.uint(v ? 1 : 0); return { t: 'b' }; }
  if (k === 's') { for (const v of vals) w.uint(strs.get(v)); return { t: 's' }; }
  if (k === 'n') {
    const s = scaleOf(vals);
    if (s === null) { for (const v of vals) w.f64(v); return { t: 'f' }; }
    let prev = 0; for (const v of vals) { const i = Math.round(v * s); w.int(i - prev); prev = i; }
    return { t: 'n', s };
  }
  if (k === 'a') {
    const L = vals[0].length;
    if (L > 0 && L <= TUPLE_MAX && vals.every(v => v.length === L)) return { t: 'u', c: Array.from({ length: L }, (_, i) => encodeCol(vals.map(v => v[i]), w, strs)) };
    for (const v of vals) w.uint(v.length);
    return { t: 'a', c: encodeCol(vals.flat(1), w, strs) };
  }
  // objects: every key seen, then each object's pattern (which keys it has, in its own order) when they don't all share one
  const keys = [], at = new Map(), pats = [], patAt = new Map(), patOf = [];
  for (const o of vals) {
    const ks = Object.keys(o); for (const key of ks) if (!at.has(key)) { at.set(key, keys.length); keys.push(key); }
    const sig = ks.map(key => at.get(key)).join(',');
    if (!patAt.has(sig)) { patAt.set(sig, pats.length); pats.push(ks.map(key => at.get(key))); }
    patOf.push(patAt.get(sig));
  }
  if (pats.length > 1) for (const i of patOf) w.uint(i);
  const c = keys.map(key => encodeCol(vals.filter(o => Object.prototype.hasOwnProperty.call(o, key)).map(o => o[key]), w, strs));
  return pats.length > 1 ? { t: 'o', k: keys, c, p: pats } : { t: 'o', k: keys, c };
}

function collectStrings(v, counts) {
  const k = kindOf(v);
  if (k === 's') counts.set(v, (counts.get(v) || 0) + 1);
  else if (k === 'a') for (const x of v) collectStrings(x, counts);
  else if (k === 'o') for (const key in v) collectStrings(v[key], counts);
}

// a JSON value -> the uncompressed file bytes (gzip them to write assets/toronto.map)
export function pack(value) {
  value = JSON.parse(JSON.stringify(value)); // what a JSON file would hold: no undefined, -0 or NaN
  const counts = new Map(); collectStrings(value, counts);
  const table = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
  const strs = new Map(table.map((s, i) => [s, i])), w = new Writer();
  const schema = encodeCol([value], w, strs);
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, schema, strings: table }));
  const body = w.bytes(), out = new Uint8Array(8 + head.length + body.length), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, head.length, true);
  out.set(head, 8); out.set(body, 8 + head.length);
  return out;
}

// the file bytes (already gunzipped) -> the JSON value
export function unpack(bytes) {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('mapcodec: not a map file');
  const hl = dv.getUint32(4, true);
  const { v, schema, strings } = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + hl)));
  if (v !== 1) throw new Error('mapcodec: unknown version ' + v);
  let p = 8 + hl;
  const uint = () => { let b = bytes[p++]; if (b < 128) return b; let r = b & 127, m = 128; do { b = bytes[p++]; r += (b & 127) * m; m *= 128; } while (b >= 128); return r; };
  // a column comes back as a Float64Array when it holds numbers (no boxing, little garbage) and an Array otherwise.
  // One small function per kind, so each hot loop gets optimized on its own.
  const nums = (n, s) => {
    const out = new Float64Array(n); let prev = 0, q = p;
    for (let i = 0; i < n; i++) {
      let b = bytes[q++], z = b & 127;
      if (b >= 128) { let m = 128; do { b = bytes[q++]; z += (b & 127) * m; m *= 128; } while (b >= 128); }
      prev += z % 2 ? -(z + 1) / 2 : z / 2;
      out[i] = prev;
    }
    p = q;
    if (s !== 1) for (let i = 0; i < n; i++) out[i] /= s;
    return out;
  };
  const f64s = n => { const out = new Float64Array(n); for (let i = 0; i < n; i++) { out[i] = dv.getFloat64(p, true); p += 8; } return out; };
  const uints = n => { const out = new Uint32Array(n); for (let i = 0; i < n; i++) out[i] = uint(); return out; };
  const strs = n => { const out = []; for (let i = 0; i < n; i++) out.push(strings[uint()]); return out; };
  const bools = n => { const out = []; for (let i = 0; i < n; i++) out.push(uint() === 1); return out; };
  const pairs = (a, b, n) => { const out = []; for (let i = 0; i < n; i++) out.push([a[i], b[i]]); return out; };
  const tuples = (cs, n) => { const out = []; for (let i = 0; i < n; i++) { const t = []; for (const c of cs) t.push(c[i]); out.push(t); } return out; };
  // arrays of numbers are built in their own functions: V8 gives each place that makes arrays one element kind, and
  // these must come out as raw doubles (as JSON.parse makes them), not boxed like the arrays of objects and strings
  const pairsNum = (a, b, n) => { const out = []; for (let i = 0; i < n; i++) { const t = [0.5, 0.5]; t[0] = a[i]; t[1] = b[i]; out.push(t); } return out; };
  const slicesNum = (lens, els, n) => {
    const out = []; let j = 0;
    for (let i = 0; i < n; i++) { const t = [0.5]; t.pop(); const e = j + lens[i]; for (; j < e; j++) t.push(els[j]); out.push(t); }
    return out;
  };
  const slices = (lens, els, n) => {
    const out = []; let j = 0;
    for (let i = 0; i < n; i++) { const t = [], e = j + lens[i]; for (; j < e; j++) t.push(els[j]); out.push(t); }
    return out;
  };
  const objs = (d, n) => {
    const nk = d.k.length, pats = d.p || [d.k.map((_, j) => j)], pid = d.p ? uints(n) : new Uint32Array(n);
    const cnt = new Array(nk).fill(0); for (let i = 0; i < n; i++) for (const j of pats[pid[i]]) cnt[j]++;
    const vs = d.c.map((c, j) => col(c, cnt[j])), at = new Array(nk).fill(0), out = [], keys = d.k;
    for (let i = 0; i < n; i++) { const o = {}, pat = pats[pid[i]]; for (let k = 0; k < pat.length; k++) { const j = pat[k]; o[keys[j]] = vs[j][at[j]++]; } out.push(o); }
    return out;
  };
  const mixed = (d, n) => {
    const tags = uints(n), cnt = d.tags.map(() => 0); for (let i = 0; i < n; i++) cnt[tags[i]]++;
    const cs = d.tags.map((t, k) => d.c[k] ? col(d.c[k], cnt[k]) : null), at = d.tags.map(() => 0), lit = { t: true, f: false, z: null }, out = [];
    for (let i = 0; i < n; i++) { const k = tags[i], t = d.tags[k]; out.push(t in lit ? lit[t] : cs[k][at[k]++]); }
    return out;
  };
  const col = (d, n) => {
    switch (d.t) {
      case 'e': return new Array(n);
      case 'z': { const out = []; for (let i = 0; i < n; i++) out.push(null); return out; }
      case 'b': return bools(n);
      case 's': return strs(n);
      case 'f': return f64s(n);
      case 'n': return nums(n, d.s);
      case 'u': { const cs = d.c.map(c => col(c, n)); return cs.length !== 2 ? tuples(cs, n) : cs.every(c => c instanceof Float64Array) ? pairsNum(cs[0], cs[1], n) : pairs(cs[0], cs[1], n); }
      case 'a': { const lens = uints(n); let tot = 0; for (let i = 0; i < n; i++) tot += lens[i]; const els = col(d.c, tot); return els instanceof Float64Array ? slicesNum(lens, els, n) : slices(lens, els, n); }
      case 'o': return objs(d, n);
      case 'm': return mixed(d, n);
    }
    throw new Error('mapcodec: unknown column ' + d.t);
  };
  return col(schema, 1)[0];
}
