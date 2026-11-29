// v-table: BFS from solved over the full move set to depth 6, stored as an open-addressing
// hash of packed states. For a state g the table answers "how short is a path g -> solved"
// (a move sequence of at most the stored depth, arbitrary faces) and reconstructs one.
// A solution u + v with u ending at a state in the table and v at most the stored depth
// covers every solution whose some G1 visit (of the u-search's axis) sits deep enough.


const [URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB] = [0, 1, 2, 3, 4, 5, 6, 7];
const [UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

/** The six face turns (checker's BASIC, U R F D L B) as slot maps. */
const BASIC_MOVES = [
  { cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

/** MOVES[m]: composed slot maps for move m = face*3 + power. */
function compose(a, b) {
  const cp = new Array(8); const co = new Array(8);
  const ep = new Array(12); const eo = new Array(12);
  for (let to = 0; to < 8; to++) { const mid = a.cp[b.cp[to]]; cp[to] = mid; co[to] = (a.co[b.cp[to]] + b.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const mid = a.ep[b.ep[to]]; ep[to] = mid; eo[to] = (a.eo[b.ep[to]] + b.eo[to]) % 2; }
  return { cp, co, ep, eo };
}
export const MOVES = (() => {
  const out = [];
  for (let face = 0; face < 6; face++) {
    const once = BASIC_MOVES[face];
    const twice = compose(once, once);
    out[face * 3] = once;
    out[face * 3 + 1] = twice;
    out[face * 3 + 2] = compose(twice, once);
  }
  return out;
})();

/** Slot maps from-slot -> (to-slot, orientation delta) per move, corners and edges. */
function slotMap(move, isCorner) {
  const n = isCorner ? 8 : 12;
  const to = new Int8Array(n); const delta = new Int8Array(n);
  const src = isCorner ? move.cp : move.ep;
  const dOri = isCorner ? move.co : move.eo;
  for (let t = 0; t < n; t++) { to[src[t]] = t; delta[src[t]] = dOri[t]; }
  return { to, delta };
}


/** Pack a state (cp, co, ep, eo slot arrays) into 3 words: cp 8x3b, co 8x2b, ep 12x4b, eo 12x1b. */
export function packState(cp, co, ep, eo, out) {
  let w0 = 0, w1 = 0, w2 = 0;
  w0 |= cp[0] | (cp[1] << 3) | (cp[2] << 6) | (cp[3] << 9) | (cp[4] << 12) | (cp[5] << 15) | (cp[6] << 18) | (cp[7] << 21);
  w0 |= co[0] << 24; w0 |= co[1] << 26; w0 |= co[2] << 28; w0 |= co[3] << 30;
  w1 |= co[4] | (co[5] << 2) | (co[6] << 4) | (co[7] << 6);
  w1 |= ep[0] << 8; w1 |= ep[1] << 12; w1 |= ep[2] << 16; w1 |= ep[3] << 20; w1 |= ep[4] << 24; w1 |= ep[5] << 28;
  w2 |= ep[6] | (ep[7] << 4) | (ep[8] << 8) | (ep[9] << 12) | (ep[10] << 16) | (ep[11] << 20);
  let eow = 0;
  for (let i = 0; i < 12; i++) eow |= eo[i] << i;
  w2 |= (eow & 0xFF) << 24;
  out[0] = w0; out[1] = w1; out[2] = w2; out[3] = (eow >>> 8) & 0xF;
}

/** Unpack 3 words back into slot arrays. */
export function unpackState(pk, cp, co, ep, eo) {
  const w0 = pk[0], w1 = pk[1], w2 = pk[2];
  cp[0] = w0 & 7; cp[1] = (w0 >> 3) & 7; cp[2] = (w0 >> 6) & 7; cp[3] = (w0 >> 9) & 7;
  cp[4] = (w0 >> 12) & 7; cp[5] = (w0 >> 15) & 7; cp[6] = (w0 >> 18) & 7; cp[7] = (w0 >> 21) & 7;
  co[0] = (w0 >> 24) & 3; co[1] = (w0 >> 26) & 3; co[2] = (w0 >> 28) & 3; co[3] = (w0 >>> 30) & 3;
  co[4] = w1 & 3; co[5] = (w1 >> 2) & 3; co[6] = (w1 >> 4) & 3; co[7] = (w1 >> 6) & 3;
  ep[0] = (w1 >> 8) & 15; ep[1] = (w1 >> 12) & 15; ep[2] = (w1 >> 16) & 15; ep[3] = (w1 >> 20) & 15; ep[4] = (w1 >> 24) & 15; ep[5] = (w1 >> 28) & 15;
  ep[6] = w2 & 15; ep[7] = (w2 >> 4) & 15; ep[8] = (w2 >> 8) & 15; ep[9] = (w2 >> 12) & 15; ep[10] = (w2 >> 16) & 15; ep[11] = (w2 >> 20) & 15;
  const eow = ((w2 >>> 24) & 0xFF) | ((pk[3] & 0xF) << 8);
  for (let i = 0; i < 12; i++) eo[i] = (eow >> i) & 1;
}

const V8A = new Int8Array(8); const V8B = new Int8Array(8);
const V12A = new Int8Array(12); const V12B = new Int8Array(12);

/** Apply move m to slot arrays in place (no allocation). */
export function applyToExact(cp, co, ep, eo, m) {
  const mv = MOVES[m];
  const c8 = V8A, o8 = V8B, e12 = V12A, o12 = V12B;
  for (let i = 0; i < 8; i++) { c8[i] = cp[i]; o8[i] = co[i]; }
  for (let i = 0; i < 12; i++) { e12[i] = ep[i]; o12[i] = eo[i]; }
  for (let to = 0; to < 8; to++) { const f = mv.cp[to]; cp[to] = c8[f]; co[to] = (o8[f] + mv.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const f = mv.ep[to]; ep[to] = e12[f]; eo[to] = (o12[f] + mv.eo[to]) % 2; }
}

/** The v-table: open addressing over packed 96-bit keys, values depth (Int8) and parent move (Int8). */
export class VTable {
  constructor(depth) {
    this.depth = depth;
  }

  build() {
    const D = this.depth;
    const cap = D <= 5 ? (1 << 20) : (1 << 24); // must exceed the depth-D state count
    const keyA = new Int32Array(cap); const keyB = new Int32Array(cap); const keyC = new Int32Array(cap); const keyD = new Int32Array(cap);
    // one byte per slot: (depth << 5) | parentMove; 255 = empty
    const meta = new Uint8Array(cap).fill(255);
    const mask = cap - 1;
    let count = 0;
    const pk = new Int32Array(4);
    const cp = new Int8Array(8), co = new Int8Array(8), ep = new Int8Array(12), eo = new Int8Array(12);
    for (let i = 0; i < 8; i++) cp[i] = i;
    for (let i = 0; i < 12; i++) ep[i] = i;
    const queue = new Int32Array(cap); let qn = 0;
    const HASH = (a, b, c, e) => (Math.imul(a, 0x9E3779B1) ^ Math.imul(b, 0x85EBCA77) ^ Math.imul(c, 0xC2B2AE3D) ^ Math.imul(e, 0x27D4EB2F)) & mask;
    const insert = (d, parentMove) => {
      packState(cp, co, ep, eo, pk);
      let h = HASH(pk[0], pk[1], pk[2], pk[3]);
      for (;;) {
        if (meta[h] === 255) {
          meta[h] = (d << 5) | parentMove;
          keyA[h] = pk[0]; keyB[h] = pk[1]; keyC[h] = pk[2]; keyD[h] = pk[3];
          count++; queue[qn++] = h;
          return;
        }
        if (keyA[h] === pk[0] && keyB[h] === pk[1] && keyC[h] === pk[2] && keyD[h] === pk[3]) return;
        h = (h + 1) & mask;
      }
    };
    insert(0, 31); // root: parent marker 31 (never a real move)
    for (let head = 0; head < qn; head++) {
      const slot = queue[head];
      const d = meta[slot] >> 5;
      if (d >= D) continue;
      pk[0] = keyA[slot]; pk[1] = keyB[slot]; pk[2] = keyC[slot]; pk[3] = keyD[slot];
      unpackState(pk, cp, co, ep, eo);
      for (let m = 0; m < 18; m++) {
        applyToExact(cp, co, ep, eo, m);
        insert(d + 1, m);
        applyToExact(cp, co, ep, eo, ((m / 3) | 0) * 3 + (2 - (m % 3)));
      }
    }
    this.cap = cap; this.mask = mask; this.count = count;
    this.keyA = keyA; this.keyB = keyB; this.keyC = keyC; this.keyD = keyD; this.meta = meta;
    this.queue = null; void queue;
    return this;
  }

  /** Depth of the shortest found path to solved (<= this.depth), or -1. */
  lookup(pk) {
    let h = (Math.imul(pk[0], 0x9E3779B1) ^ Math.imul(pk[1], 0x85EBCA77) ^ Math.imul(pk[2], 0xC2B2AE3D) ^ Math.imul(pk[3], 0x27D4EB2F)) & this.mask;
    for (;;) {
      if (this.meta[h] === 255) return -1;
      if (this.keyA[h] === pk[0] && this.keyB[h] === pk[1] && this.keyC[h] === pk[2] && this.keyD[h] === pk[3]) return this.meta[h] >> 5;
      h = (h + 1) & this.mask;
    }
  }

  /** Reconstruct moves from state pk back to solved (application order). */
  pathFrom(pk, outMoves) {
    let h = (Math.imul(pk[0], 0x9E3779B1) ^ Math.imul(pk[1], 0x85EBCA77) ^ Math.imul(pk[2], 0xC2B2AE3D) ^ Math.imul(pk[3], 0x27D4EB2F)) & this.mask;
    for (;;) {
      if (this.keyA[h] === pk[0] && this.keyB[h] === pk[1] && this.keyC[h] === pk[2] && this.keyD[h] === pk[3]) break;
      if (this.meta[h] === 255) throw new Error('vtable path: state missing');
      h = (h + 1) & this.mask;
    }
    const cp = new Int8Array(8), co = new Int8Array(8), ep = new Int8Array(12), eo = new Int8Array(12);
    const pk2 = new Int32Array(4);
    let slot = h;
    let n = 0;
    while (this.meta[slot] !== 31) {
      const m = this.meta[slot] & 31;
      const inv = ((m / 3) | 0) * 3 + (2 - (m % 3));
      outMoves[n++] = inv;
      pk2[0] = this.keyA[slot]; pk2[1] = this.keyB[slot]; pk2[2] = this.keyC[slot]; pk2[3] = this.keyD[slot];
      unpackState(pk2, cp, co, ep, eo);
      applyToExact(cp, co, ep, eo, inv);
      packState(cp, co, ep, eo, pk2);
      let h2 = (Math.imul(pk2[0], 0x9E3779B1) ^ Math.imul(pk2[1], 0x85EBCA77) ^ Math.imul(pk2[2], 0xC2B2AE3D) ^ Math.imul(pk2[3], 0x27D4EB2F)) & this.mask;
      for (;;) {
        if (this.keyA[h2] === pk2[0] && this.keyB[h2] === pk2[1] && this.keyC[h2] === pk2[2] && this.keyD[h2] === pk2[3]) break;
        if (this.meta[h2] === 255) throw new Error('vtable path lost');
        h2 = (h2 + 1) & this.mask;
      }
      slot = h2;
    }
    return n;
  }
}
