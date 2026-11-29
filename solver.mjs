// Two-phase (Kociemba-style) Rubik's cube solver for make.fun's rubiks-cube-solver-01,
// scored in the half-turn metric. Phase 1 orients every corner and edge and pulls the four
// UD-slice edges back into their slice; phase 2 finishes with the ten moves
// U U2 U' D D2 D' L2 B2 R2 F2, which cannot disturb either invariant.
//
// Determinism contract: the search is bounded by an explicit node count, never by a clock,
// so the same input always yields the same answer bytes no matter how fast the box is.
//
// Cubie conventions mirror the kit's checker: corner slots URF UFL ULB UBR DFR DLF DBL DRB,
// edge slots UR UF UL UB DR DF DL DB FR FL BL BR, and a move is face * 3 + power.
// The facelet layout and the six basic face turns are the checker's own constant data
// (cubejs-derived, MIT, see NOTICE).

const FACES = 'URFDLB';
// slot indices of the FR, FL, BL, BR edges — the UD-slice members
const [FR, FL, BL, BR] = [8, 9, 10, 11];
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;

// For each corner/edge slot, the facelet positions its stickers occupy when home.
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// One entry per face U R F D L B. A turn sends new cp[to] = old cp[act.cp[to]] and adds
// act.extra[to] to the orientation of the piece landing in slot `to` (corners mod 3,
// edges mod 2). Written out slot by slot — every solver table below is built from these.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

/** "R U2 F'" style text → move numbers, or null when any token is not a move. */
export function parseMoves(text) {
  const out = [];
  for (const tok of String(text).split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

/** A 54-letter facelet string → cubie state, or null when it names no legal cube. */
export function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = [0, 0, 0, 0, 0, 0, 0, 0], co = [0, 0, 0, 0, 0, 0, 0, 0];
  const ep = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    // the U/D-coloured sticker tells how the piece is twisted in its slot
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j; co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j; eo[i] = o;
  }
  return { cp, co, ep, eo };
}

/** Replays move numbers on a cubie state (the caller's arrays are copied, not mutated). */
export function applyMoves(st, moves) {
  const cp = st.cp.slice(), co = st.co.slice(), ep = st.ep.slice(), eo = st.eo.slice();
  for (const m of moves) {
    const ca = C_ACT[m], ea = E_ACT[m];
    const ncp = new Array(8), nco = new Array(8);
    for (let to = 0; to < 8; to++) { ncp[to] = cp[ca.cp[to]]; nco[to] = (co[ca.cp[to]] + ca.extra[to]) % 3; }
    const nep = new Array(12), neo = new Array(12);
    for (let to = 0; to < 12; to++) { nep[to] = ep[ea.cp[to]]; neo[to] = (eo[ea.cp[to]] + ea.extra[to]) % 2; }
    cp.splice(0, 8, ...ncp); co.splice(0, 8, ...nco);
    ep.splice(0, 12, ...nep); eo.splice(0, 12, ...neo);
  }
  return { cp, co, ep, eo };
}

// ---------------------------------------------------------------------------
// The 18 move actions. A power-k turn is the basic turn applied k + 1 times; composition
// follows the chain rule for "to"-indexed tables: new src = a.cp[b.cp[to]], and the
// orientations accumulate along the chain (mod 3 for corners, mod 2 for edges).
// ---------------------------------------------------------------------------
const C_ACT = [], E_ACT = [];
{
  const compose = (a, b) => {
    const cp = new Array(b.cp.length), extra = new Array(b.cp.length);
    for (let to = 0; to < b.cp.length; to++) {
      const mid = b.cp[to];
      cp[to] = a.cp[mid];
      extra[to] = (a.extra[mid] + b.extra[to]) % (b.mod3 ? 3 : 2);
    }
    return { cp, extra, mod3: b.mod3 };
  };
  for (let face = 0; face < 6; face++) {
    let c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], extra: [0, 0, 0, 0, 0, 0, 0, 0], mod3: true };
    let e = { cp: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], extra: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], mod3: false };
    for (let power = 0; power < 3; power++) {
      c = compose(c, { cp: BASIC[face].cp, extra: BASIC[face].co, mod3: true });
      e = compose(e, { cp: BASIC[face].ep, extra: BASIC[face].eo, mod3: false });
      C_ACT[face * 3 + power] = c;
      E_ACT[face * 3 + power] = e;
    }
  }
}

// ---------------------------------------------------------------------------
// Coordinates
//   twist  0..2186   corner orientation: co[0..6] in base 3 (co[7] follows mod 3)
//   flip   0..2047   edge orientation:   eo[0..10] in base 2 (eo[11] follows mod 2)
//   slice  0..494    which four positions hold the UD-slice edges
//   cperm  0..40319  the corner permutation (phase 2)
//   eperm  0..40319  the order of the eight UD edges in positions 0..7 (phase 2)
//   saperm 0..23     the order of the four slice edges in positions 8..11 (phase 2)
// ---------------------------------------------------------------------------

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_SAPERM = 24;
const fact = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const pow3 = [1, 3, 9, 27, 81, 243, 729];
const pow2 = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];

// Masks of the 495 ways to place four slice edges among twelve slots. The solved cube's
// mask (positions 8..11) is rotated to coordinate 0 so BFS goal == coordinate 0.
const SLICE_MASK = new Int16Array(4096).fill(-1);
const SLICE_LIST = [];
{
  const all = [];
  for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) for (let c = b + 1; c < 12; c++) for (let d = c + 1; d < 12; d++) all.push((1 << a) | (1 << b) | (1 << c) | (1 << d));
  const goal = (1 << 8) | (1 << 9) | (1 << 10) | (1 << 11);
  const at = all.indexOf(goal);
  for (let i = 0; i < all.length; i++) {
    const mask = all[(at + i) % all.length];
    SLICE_MASK[mask] = i;
    SLICE_LIST.push(mask);
  }
}

/** Lehmer-code ranking of a permutation of 0..n-1. */
function encodePerm(p, n) {
  let v = 0;
  for (let i = 0; i < n - 1; i++) {
    let less = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) less++;
    v = v * (n - i) + less;
  }
  return v;
}

/** The inverse of encodePerm, written into `out`. */
function decodePerm(v, n, out) {
  const rest = [];
  for (let i = 0; i < n; i++) rest.push(i);
  for (let i = 0; i < n; i++) {
    const ff = fact[n - 1 - i];
    const q = (v / ff) | 0;
    v -= q * ff;
    out[i] = rest.splice(q, 1)[0];
  }
  return out;
}

/** All five coordinates of a cubie state. */
export function coordsOf(st) {
  let twist = 0;
  for (let i = 0; i < 7; i++) twist += st.co[i] * pow3[i];
  let flip = 0;
  for (let i = 0; i < 11; i++) flip += st.eo[i] * pow2[i];
  const mask = (1 << st.ep.indexOf(FR)) | (1 << st.ep.indexOf(FL)) | (1 << st.ep.indexOf(BL)) | (1 << st.ep.indexOf(BR));
  const slice = SLICE_MASK[mask];
  const cperm = encodePerm(st.cp, 8);
  const up = [], sp = [];
  for (let p = 0; p < 12; p++) (p < 8 ? up : sp).push(st.ep[p]);
  return { twist, flip, slice, cperm, eperm: encodePerm(up, 8), saperm: encodePerm(sp, 4) };
}

// ---------------------------------------------------------------------------
// Move tables: for every move m and coordinate value v, the value after applying m.
// ---------------------------------------------------------------------------

// The ten phase-2 moves, in the order the phase-2 search tries them: U U2 U' D D2 D' L2 B2 R2 F2.
const P2_MOVES = [0, 1, 2, 9, 10, 11, 13, 16, 4, 7];
const N_P2 = P2_MOVES.length;
let TWIST_MV, FLIP_MV, SLICE_MV, CPERM_MV, EPERM_MV, SAPERM_MV;

export function initTables() {
  if (TWIST_MV) return;
  {
    const t = new Int16Array(N_TWIST * 18);
    const ori = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let v = 0; v < N_TWIST; v++) {
      let x = v;
      for (let i = 6; i >= 0; i--) { ori[i] = (x / pow3[i]) | 0; x -= ori[i] * pow3[i]; }
      ori[7] = (3 - (ori[0] + ori[1] + ori[2] + ori[3] + ori[4] + ori[5] + ori[6]) % 3) % 3;
      for (let m = 0; m < 18; m++) {
        const act = C_ACT[m];
        let nv = 0;
        for (let to = 0; to < 7; to++) nv += ((ori[act.cp[to]] + act.extra[to]) % 3) * pow3[to];
        t[v * 18 + m] = nv;
      }
    }
    TWIST_MV = t;
  }
  {
    const t = new Int16Array(N_FLIP * 18);
    const ori = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let v = 0; v < N_FLIP; v++) {
      let x = v;
      for (let i = 10; i >= 0; i--) { ori[i] = (x / pow2[i]) | 0; x -= ori[i] * pow2[i]; }
      ori[11] = (ori[0] + ori[1] + ori[2] + ori[3] + ori[4] + ori[5] + ori[6] + ori[7] + ori[8] + ori[9] + ori[10]) % 2;
      for (let m = 0; m < 18; m++) {
        const act = E_ACT[m];
        let nv = 0;
        for (let to = 0; to < 11; to++) nv += ((ori[act.cp[to]] + act.extra[to]) % 2) * pow2[to];
        t[v * 18 + m] = nv;
      }
    }
    FLIP_MV = t;
  }
  {
    const t = new Int16Array(N_SLICE * 18);
    for (let v = 0; v < N_SLICE; v++) {
      const mask = SLICE_LIST[v];
      const inSlice = new Array(12);
      for (let p = 0; p < 12; p++) inSlice[p] = (mask >> p) & 1;
      for (let m = 0; m < 18; m++) {
        const act = E_ACT[m];
        let mask2 = 0;
        for (let to = 0; to < 12; to++) if (inSlice[act.cp[to]]) mask2 |= 1 << to;
        t[v * 18 + m] = SLICE_MASK[mask2];
      }
    }
    SLICE_MV = t;
  }
  CPERM_MV = permMoveTable(8, (m, to) => C_ACT[m].cp[to]);
  EPERM_MV = permMoveTable(8, (m, to) => E_ACT[m].cp[to]);
  SAPERM_MV = permMoveTable(4, (m, to) => E_ACT[m].cp[to + 8] - 8);
}

/** For every permutation value and phase-2 move, the value after the move. */
function permMoveTable(n, srcOf) {
  const size = fact[n];
  const t = new Int32Array(size * N_P2);
  const p = new Array(n), work = new Array(n);
  for (let v = 0; v < size; v++) {
    decodePerm(v, n, p);
    for (let mi = 0; mi < N_P2; mi++) {
      const m = P2_MOVES[mi];
      for (let to = 0; to < n; to++) work[to] = p[srcOf(m, to)];
      t[v * N_P2 + mi] = encodePerm(work, n);
    }
  }
  return t;
}

// ---------------------------------------------------------------------------
// Pruning tables. Each is the *exact* distance from a joint coordinate to its goal,
// computed by BFS outward from the goal — a perfect heuristic, so a node that cannot
// reach the goal within the remaining depth is pruned with certainty, never by guesswork.
// ---------------------------------------------------------------------------

let PRUNE_TS, PRUNE_FS, PRUNE_CS, PRUNE_ES;

export function initPrune() {
  if (PRUNE_TS) return;
  PRUNE_TS = bfs(N_TWIST * N_SLICE, 18, (j, m) => {
    const tw = (j / N_SLICE) | 0, sl = j % N_SLICE;
    return TWIST_MV[tw * 18 + m] * N_SLICE + SLICE_MV[sl * 18 + m];
  });
  PRUNE_FS = bfs(N_FLIP * N_SLICE, 18, (j, m) => {
    const fl = (j / N_SLICE) | 0, sl = j % N_SLICE;
    return FLIP_MV[fl * 18 + m] * N_SLICE + SLICE_MV[sl * 18 + m];
  });
  PRUNE_CS = bfs(fact[8] * N_SAPERM, N_P2, (j, m) => {
    const cp = (j / N_SAPERM) | 0, sa = j % N_SAPERM;
    return CPERM_MV[cp * N_P2 + m] * N_SAPERM + SAPERM_MV[sa * N_P2 + m];
  });
  PRUNE_ES = bfs(fact[8] * N_SAPERM, N_P2, (j, m) => {
    const ep = (j / N_SAPERM) | 0, sa = j % N_SAPERM;
    return EPERM_MV[ep * N_P2 + m] * N_SAPERM + SAPERM_MV[sa * N_P2 + m];
  });
}

/** BFS from goal 0 over a joint coordinate space; `step(j, m)` is the next joint index. */
function bfs(size, nMoves, step) {
  const dist = new Uint8Array(size).fill(255);
  dist[0] = 0;
  let frontier = [0];
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const j of frontier) {
      for (let m = 0; m < nMoves; m++) {
        const nj = step(j, m);
        if (dist[nj] === 255) { dist[nj] = d; next.push(nj); }
      }
    }
    frontier = next;
  }
  return dist;
}

// ---------------------------------------------------------------------------
// The search. Nodes are counted per solve; past the budget the search stops and the best
// solution so far answers. The phase-1 DFS carries the full cubie state in place (with
// undo), so a phase-1 goal can read its phase-2 coordinates directly.
// ---------------------------------------------------------------------------

class BudgetExhausted {}
class StopPass {}
const ZERO8 = [0, 0, 0, 0, 0, 0, 0, 0];
const ZERO12 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

export class Solver {
  constructor() {
    initTables();
    initPrune();
    // undo stacks for the in-place cubie arrays, one slot per depth
    this.cStack = new Int8Array(13 * 24);
    this.eStack = new Int8Array(13 * 24);
    this.faceOf = new Int8Array(18);
    for (let m = 0; m < 18; m++) this.faceOf[m] = (m / 3) | 0;
    this.moves = new Array(32);
  }

  /** The tracked state after a pass ended by a throw: unwinding skipped the undos. */
  resetState(c) {
    this.cp = this.cp0.slice();
    this.ep = this.ep0.slice();
    this.twist = c.twist; this.flip = c.flip; this.slice = c.slice;
  }

  /**
   * Solves one cube. `nodeBudget` bounds the search's node count. The phase-1 depths run
   * deepest first: a deep phase-1 solution leaves a shallow phase 2, so the first answer
   * comes cheap; every later answer only has to beat the best so far, which tightens the
   * phase-2 bound as the search goes. Past the budget the best answer so far returns.
   */
  solve(st, nodeBudget, par = 14, startLen = 99) {
    const c = coordsOf(st);
    if (c.twist === 0 && c.flip === 0 && c.slice === 0 && c.cperm === 0 && c.eperm === 0 && c.saperm === 0) return [];
    this.cp0 = st.cp.slice();
    this.ep0 = st.ep.slice();
    this.nodes = 0;
    this.p2nodes = 0;
    this.budget = nodeBudget;
    this.p2cap = Math.max(50_000, Math.min(2_000_000, (nodeBudget / 8) | 0));
    this.best = null;
    this.bestLen = Math.min(99, startLen);
    this.resetState(c);
    try {
      for (let d1 = 12; d1 >= 0; d1--) {
        if (PRUNE_TS[c.twist * N_SLICE + c.slice] > d1 || PRUNE_FS[c.flip * N_SLICE + c.slice] > d1) continue;
        try { this.search1(d1, d1, -1, 0, 0); } catch (e) {
          if (e instanceof BudgetExhausted) { this.resetState(c); break; }
          throw e;
        }
        this.resetState(c);
      }
    } catch (e) { if (!(e instanceof BudgetExhausted)) throw e; }
    return this.best;
  }

  /** IDA* over phase 1: `left` moves left, no move of the last face. */
  search1(left, d1, lastFace, nm, maxLen2) {
    if (this.nodes >= this.budget) throw new BudgetExhausted();
    this.nodes++;
    if (this.bestLen <= this.target) throw new StopPass();
    const tw = this.twist, fl = this.flip, sl = this.slice;
    if (left === 0) {
      // the parent pruned every child it called, so this is a true phase-1 goal
      this.tryPhase2(nm, d1);
      return;
    }
    for (let m = 0; m < 18; m++) {
      const face = this.faceOf[m];
      if (face === lastFace) continue;
      // prune the child here: a table lookup beats a function call for dead branches
      const twN = TWIST_MV[tw * 18 + m], flN = FLIP_MV[fl * 18 + m], slN = SLICE_MV[sl * 18 + m];
      if (PRUNE_TS[twN * N_SLICE + slN] > left - 1 || PRUNE_FS[flN * N_SLICE + slN] > left - 1) continue;
      // apply the move in place: save every old value first, then read sources from the save
      const cs = this.cStack, es = this.eStack, off = nm * 24;
      const ca = C_ACT[m], ea = E_ACT[m];
      for (let to = 0; to < 8; to++) cs[off + to] = this.cp[to];
      for (let to = 0; to < 12; to++) es[off + to] = this.ep[to];
      for (let to = 0; to < 8; to++) this.cp[to] = cs[off + ca.cp[to]];
      for (let to = 0; to < 12; to++) this.ep[to] = es[off + ea.cp[to]];
      this.twist = twN; this.flip = flN; this.slice = slN;
      this.moves[nm] = m;
      this.search1(left - 1, d1, face, nm + 1, maxLen2);
      for (let to = 0; to < 8; to++) this.cp[to] = cs[off + to];
      for (let to = 0; to < 12; to++) this.ep[to] = es[off + to];
      this.twist = tw; this.flip = fl; this.slice = sl;
    }
  }

  /** A phase-1 goal: read the phase-2 start coordinates, then search phase 2. */
  tryPhase2(nm, d1) {
    const c2 = coordsOf({ cp: this.cp, co: ZERO8, ep: this.ep, eo: ZERO12 });
    // phase-2 IDA*, shortest first, bounded by one move under the best total so far
    const maxLen2 = (this.bestLen === 99 ? 22 : this.bestLen - 1) - d1;
    if (maxLen2 < 0) return;
    this.p2nodes = 0;
    for (let d2 = 0; d2 <= maxLen2; d2++) {
      if (this.search2(c2.cperm, c2.eperm, c2.saperm, d2, d2, -1, nm)) {
        const total = d1 + d2;
        if (total < this.bestLen) {
          this.bestLen = total;
          this.best = this.moves.slice(0, nm).concat(this.p2moves.slice(0, d2));
        }
        return;
      }
    }
  }

  /** Phase-2 IDA* on (cperm, eperm, saperm) with the ten phase-2 moves. */
  search2(cpI, epI, saI, left, d2, lastP2, nm1) {
    if (this.nodes >= this.budget) throw new BudgetExhausted();
    this.nodes++;
    if (++this.p2nodes > this.p2cap) return false;
    if (PRUNE_CS[cpI * N_SAPERM + saI] > left || PRUNE_ES[epI * N_SAPERM + saI] > left) return false;
    if (left === 0) {
      if (cpI === 0 && epI === 0 && saI === 0) {
        this.p2moves = this.moves.slice(nm1, nm1 + d2).map((x) => x);
        return true;
      }
      return false;
    }
    for (let mi = 0; mi < N_P2; mi++) {
      const face = this.faceOf[P2_MOVES[mi]];
      if (face === lastP2) continue;
      const ncp = CPERM_MV[cpI * N_P2 + mi], nep = EPERM_MV[epI * N_P2 + mi], nsa = SAPERM_MV[saI * N_P2 + mi];
      this.moves[nm1 + (d2 - left)] = P2_MOVES[mi];
      if (this.search2(ncp, nep, nsa, left - 1, d2, face, nm1)) return true;
    }
    return false;
  }
}

// debug accessor for local tests (harmless in production)
export function _dbg() {
  return { TWIST_MV, FLIP_MV, SLICE_MV, CPERM_MV, EPERM_MV, SAPERM_MV, C_ACT, E_ACT, PRUNE_TS, PRUNE_FS, PRUNE_CS, PRUNE_ES };
}
