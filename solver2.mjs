// G1-sandwich solver for rubiks-cube-solver-01: extends the two-phase scheme with
//  - a v-table (BFS from solved to depth V_DEPTH over all 18 moves) that answers, for any
//    state, the shortest path to solved of at most V_DEPTH moves, and
//  - tails: after a phase-1 goal (a state in G1) up to TAIL_MAX further moves of any face,
//    each tail-end probed against the v-table.
// A solution a + b + c with a = phase-1 (<= 12 moves, ends in G1), b = tail (<= TAIL_MAX,
// any moves), c = the table's path (<= V_DEPTH) covers every solution of length
// <= 12 + TAIL_MAX + V_DEPTH that visits G1 (on the searched axis) early enough.
// Phase 2 (exact, unbounded length) still runs at every G1 state, so no two-phase
// solution is lost. Tails prune on the phase-1 projection distances: the (twist, slice)
// and (flip, slice) projections are exact distances to G1, and G1 contains the solved
// cube, so each bounds dist-to-solved from below.
// Everything budgets by node counts; no clock reads, so runs are byte-deterministic.

import { coordsOf, _dbg } from './solver.mjs';
import { VTable, packState } from './vtable.mjs';

let TWIST_MV, FLIP_MV, SLICE_MV, CPERM_MV, EPERM_MV, SAPERM_MV, C_ACT, E_ACT, PRUNE_TS, PRUNE_FS, PRUNE_CS, PRUNE_ES;
/** Snapshot the base module's tables (built by its Solver constructor). */
function grabTables() {
  ({ TWIST_MV, FLIP_MV, SLICE_MV, CPERM_MV, EPERM_MV, SAPERM_MV, C_ACT, E_ACT, PRUNE_TS, PRUNE_FS, PRUNE_CS, PRUNE_ES } = _dbg());
}
const N_SLICE = 495, N_SAPERM = 24, N_P2 = 10;
const P2_MOVES = [0, 1, 2, 9, 10, 11, 13, 16, 4, 7]; // U U2 U' D D2 D' L2 B2 R2 F2

const ZERO8 = [0, 0, 0, 0, 0, 0, 0, 0];
const ZERO12 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

class BudgetExhausted {}
const LVLS = 18; // undo levels: 13 phase-1 + 5 tail
const STRIDE = 24;

export class Solver2 {
  constructor(vt) {
    grabTables();
    this.vt = vt;
    this.cStack = new Int8Array(LVLS * STRIDE);
    this.eStack = new Int8Array(LVLS * STRIDE);
    this.faceOf = new Int8Array(18);
    for (let m = 0; m < 18; m++) this.faceOf[m] = (m / 3) | 0;
    this.moves = new Array(40);
    this.pk = new Int32Array(4);
    this.workState = { cp: new Array(8), co: new Array(8), ep: new Array(12), eo: new Array(12) };
  }

  /** Solve one (already conjugated) state. Returns the best move list, or null. */
  solve(st, nodeBudget, startLen = 99, tailMax = 4, tailBudget = 8_000_000) {
    const c = coordsOf(st);
    this.cp0 = st.cp.slice();
    this.co0 = st.co.slice();
    this.ep0 = st.ep.slice();
    this.eo0 = st.eo.slice();
    this.nodes = 0;
    this.tailNodes = 0;
    this.budget = nodeBudget;
    this.tailBudget = tailBudget;
    this.p2cap = Math.max(50_000, Math.min(2_000_000, (nodeBudget / 8) | 0));
    this.tailMax = tailMax;
    this.best = null;
    this.bestLen = Math.min(99, startLen);
    this.resetState(c);
    try {
      for (let d1 = 12; d1 >= 0; d1--) {
        if (PRUNE_TS[c.twist * N_SLICE + c.slice] > d1 || PRUNE_FS[c.flip * N_SLICE + c.slice] > d1) continue;
        try { this.search1(d1, d1, -1, 0); } catch (e) {
          if (e instanceof BudgetExhausted) { this.resetState(c); break; }
          throw e;
        }
        this.resetState(c);
      }
    } catch (e) { if (!(e instanceof BudgetExhausted)) throw e; }
    return this.best;
  }

  resetState(c) {
    this.cp = this.cp0.slice();
    this.co = this.co0.slice();
    this.ep = this.ep0.slice();
    this.eo = this.eo0.slice();
    this.twist = c.twist; this.flip = c.flip; this.slice = c.slice;
  }

  /** Phase-1 IDDFS: depth `left` left, no move of the last face. */
  search1(left, d1, lastFace, nm) {
    if (this.nodes >= this.budget) throw new BudgetExhausted();
    this.nodes++;
    const tw = this.twist, fl = this.flip, sl = this.slice;
    if (left === 0) {
      this.atGoal(d1, nm);
      return;
    }
    for (let m = 0; m < 18; m++) {
      const face = this.faceOf[m];
      if (face === lastFace) continue;
      const twN = TWIST_MV[tw * 18 + m], flN = FLIP_MV[fl * 18 + m], slN = SLICE_MV[sl * 18 + m];
      if (PRUNE_TS[twN * N_SLICE + slN] > left - 1 || PRUNE_FS[flN * N_SLICE + slN] > left - 1) continue;
      const cs = this.cStack, es = this.eStack, off = nm * STRIDE;
      const ca = C_ACT[m], ea = E_ACT[m];
      for (let to = 0; to < 8; to++) { cs[off + to] = this.cp[to]; cs[off + 8 + to] = this.co[to]; }
      for (let to = 0; to < 12; to++) { es[off + to] = this.ep[to]; es[off + 12 + to] = this.eo[to]; }
      for (let to = 0; to < 8; to++) { this.cp[to] = cs[off + ca.cp[to]]; this.co[to] = (cs[off + 8 + ca.cp[to]] + ca.extra[to]) % 3; }
      for (let to = 0; to < 12; to++) { this.ep[to] = es[off + ea.cp[to]]; this.eo[to] = (es[off + 12 + ea.cp[to]] + ea.extra[to]) % 2; }
      this.twist = twN; this.flip = flN; this.slice = slN;
      this.moves[nm] = m;
      this.search1(left - 1, d1, face, nm + 1);
      for (let to = 0; to < 8; to++) { this.cp[to] = cs[off + to]; this.co[to] = cs[off + 8 + to]; }
      for (let to = 0; to < 12; to++) { this.ep[to] = es[off + to]; this.eo[to] = es[off + 12 + to]; }
      this.twist = tw; this.flip = fl; this.slice = sl;
    }
  }

  /** A phase-1 goal: exact phase 2, then the v-table, then tails. */
  atGoal(d1, nm) {
    if (d1 >= this.bestLen) return;
    this.tryPhase2(nm, d1, ZERO8, ZERO12);
    this.probeV(d1, nm, 0, ZERO8, ZERO12);
    if (this.tailMax > 0 && d1 + 2 <= this.bestLen - 1 && this.tailNodes < this.tailBudget) {
      this.tailDFS(0, d1, nm, this.faceOf[this.moves[nm - 1]] ?? -1, 0, 0, 0);
    }
  }

  /** Probe the v-table at the current state; record d1 + t + depth when shorter. */
  probeV(d1, nm, t, co, eo) {
    const ws = this.workState;
    for (let i = 0; i < 8; i++) ws.cp[i] = this.cp[i];
    for (let i = 0; i < 12; i++) ws.ep[i] = this.ep[i];
    packState(ws.cp, co, ws.ep, eo, this.pk);
    const dv = this.vt.lookup(this.pk);
    if (dv < 0) return false;
    const total = d1 + t + dv;
    if (total < this.bestLen) {
      const vmoves = new Array(dv);
      this.vt.pathFrom(this.pk, vmoves);
      this.bestLen = total;
      this.best = this.moves.slice(0, nm).concat(vmoves);
      return true;
    }
    return false;
  }

  /** Tails: `depth` tail moves applied so far after the phase-1 prefix of `nm` moves.
   * The tail state's projections are (tw, fl, sl) — all zero at the goal itself. */
  tailDFS(depth, d1, nm, lastFace, tw, fl, sl) {
    if (this.tailNodes >= this.tailBudget || this.nodes >= this.budget) return;
    this.tailNodes++;
    if (d1 + depth + 1 >= this.bestLen) return; // even one more move cannot help
    for (let m = 0; m < 18; m++) {
      const face = this.faceOf[m];
      if (face === lastFace) continue;
      if (d1 + depth + 1 >= this.bestLen) return;
      const twN = TWIST_MV[tw * 18 + m], flN = FLIP_MV[fl * 18 + m], slN = SLICE_MV[sl * 18 + m];
      // the tail-end must still reach solved within the allowance
      const rem = this.bestLen - 1 - d1 - (depth + 1);
      const lb = PRUNE_TS[twN * N_SLICE + slN] > PRUNE_FS[flN * N_SLICE + slN] ? PRUNE_TS[twN * N_SLICE + slN] : PRUNE_FS[flN * N_SLICE + slN];
      if (lb > rem) continue;
      const cs = this.cStack, es = this.eStack, off = (13 + depth) * STRIDE;
      const ca = C_ACT[m], ea = E_ACT[m];
      for (let to = 0; to < 8; to++) { cs[off + to] = this.cp[to]; cs[off + 8 + to] = this.co[to]; }
      for (let to = 0; to < 12; to++) { es[off + to] = this.ep[to]; es[off + 12 + to] = this.eo[to]; }
      for (let to = 0; to < 8; to++) { this.cp[to] = cs[off + ca.cp[to]]; this.co[to] = (cs[off + 8 + ca.cp[to]] + ca.extra[to]) % 3; }
      for (let to = 0; to < 12; to++) { this.ep[to] = es[off + ea.cp[to]]; this.eo[to] = (es[off + 12 + ea.cp[to]] + ea.extra[to]) % 2; }
      this.moves[nm + depth] = m;
      this.probeV(d1, nm + depth + 1, depth + 1, this.co, this.eo);
      if (depth + 1 < this.tailMax && rem > 1) {
        this.tailDFS(depth + 1, d1, nm, face, twN, flN, slN);
      }
      for (let to = 0; to < 8; to++) { this.cp[to] = cs[off + to]; this.co[to] = cs[off + 8 + to]; }
      for (let to = 0; to < 12; to++) { this.ep[to] = es[off + to]; this.eo[to] = es[off + 12 + to]; }
    }
  }

  /** Exact phase-2 IDDFS from the current in-place state; co/eo are the caller's view. */
  tryPhase2(nm, d1, co, eo) {
    const ws = this.workState;
    for (let i = 0; i < 8; i++) { ws.cp[i] = this.cp[i]; ws.co[i] = co[i]; }
    for (let i = 0; i < 12; i++) { ws.ep[i] = this.ep[i]; ws.eo[i] = eo[i]; }
    const c2 = coordsOf(ws);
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

  /** Phase-2 IDDFS on (cperm, eperm, saperm) with the ten phase-2 moves. */
  search2(cpI, epI, saI, left, d2, lastP2, nm1) {
    if (this.nodes >= this.budget) throw new BudgetExhausted();
    this.nodes++;
    if (++this.p2nodes > this.p2cap) return false;
    if (PRUNE_CS[cpI * N_SAPERM + saI] > left || PRUNE_ES[epI * N_SAPERM + saI] > left) return false;
    if (left === 0) {
      if (cpI === 0 && epI === 0 && saI === 0) {
        this.p2moves = this.moves.slice(nm1, nm1 + d2);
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
