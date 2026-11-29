// Three-axis sandwich driver: run the G1-sandwich solver on the UD, RL and FB axis
// conjugates of a cube and map each axis's solution back through its rotation.
import { Solver2 } from './solver2.mjs';
import { fromFacelets, applyMoves } from './solver.mjs';

const FACES = 'URFDLB';

/** All 24 proper rotations as facelet permutations with forward face maps. */
export function rotations24() {
  const mul = (a, b) => a.map((row) => row.map((_, j) => row.reduce((s, v, k) => s + v * b[k][j], 0)));
  const apply = (m, v) => m.map((row) => row.reduce((s, x, k) => s + x * v[k], 0));
  const Mx = [[1, 0, 0], [0, 0, -1], [0, 1, 0]], My = [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], Mz = [[0, -1, 0], [1, 0, 0], [0, 0, 1]];
  const seen = new Map();
  seen.set(JSON.stringify([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  let fr = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
  while (fr.length) {
    const nf = [];
    for (const m of fr) for (const g of [Mx, My, Mz]) {
      const n = mul(m, g); const k = JSON.stringify(n);
      if (!seen.has(k)) { seen.set(k, n); nf.push(n); }
    }
    fr = nf;
  }
  const SLOT = slots();
  const SLOT_AT = new Map(SLOT.map((s, i) => [s.p.join(',') + '|' + s.n.join(','), i]));
  const out = [];
  for (const m of seen.values()) {
    const perm = new Int8Array(54);
    const tgt = new Map();
    for (let i = 0; i < 54; i++) {
      const s = SLOT[i];
      tgt.set(i, SLOT_AT.get(apply(m, s.p).join(',') + '|' + apply(m, s.n).join(',')));
    }
    for (let i = 0; i < 54; i++) perm[i] = tgt.get(i);
    const fwd = new Array(6);
    for (let fi = 0; fi < 6; fi++) fwd[fi] = (perm[9 * fi + 4] / 9) | 0;
    out.push({ perm, fwd });
  }
  return out;
}

function slots() {
  const out = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [c - 1, 1, r - 1], n: [0, 1, 0] });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [1, 1 - r, 1 - c], n: [1, 0, 0] });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [c - 1, 1 - r, 1], n: [0, 0, 1] });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [c - 1, -1, 1 - r], n: [0, -1, 0] });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [-1, 1 - r, c - 1], n: [-1, 0, 0] });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [1 - c, 1 - r, -1], n: [0, 0, -1] });
  return out;
}

/** Conjugate a cubie state by a rotation: rotate the facelets and re-read. */
export function conjugateState(rot, st) {
  const facelets = stateToFacelets(st);
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    const colour = FACES.indexOf(facelets[i]);
    out[rot.perm[i]] = FACES[rot.fwd[colour]];
  }
  return fromFacelets(out.join(''));
}

export function stateToFacelets(st) {
  // minimal facelet writer matching the checker's conventions
  const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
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
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + st.co[i]) % 3]] = CORNER_COLOR[st.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + st.eo[i]) % 2]] = EDGE_COLOR[st.ep[i]][n];
  return out.join('');
}

/** One axis representative per distinct conjugate subgroup beyond UD. */
export function axisReps() {
  const rots = rotations24();
  const ud = rots.find((r) => r.fwd.join(',') === '0,1,2,3,4,5');
  const rl = rots.find((r) => r.fwd[0] === 1);
  const fb = rots.find((r) => r.fwd[0] === 2);
  return [
    { rot: ud, inv: invOf(ud) },
    { rot: rl, inv: invOf(rl) },
    { rot: fb, inv: invOf(fb) },
  ];
}

export function invOf(rot) {
  const inv = new Array(6);
  for (let fi = 0; fi < 6; fi++) inv[rot.fwd[fi]] = fi;
  return inv;
}

/** Solve with three axes; returns { moves, length, axis } or null. */
export function solve3Axis(solver2, st, budgetPerAxis, startLen, tailMax, tailBudget) {
  const reps = axisReps();
  let best = null;
  let bestLen = startLen;
  let bestAxis = -1;
  const st0 = { cp: st.cp, co: st.co, ep: st.ep, eo: st.eo };
  for (let a = 0; a < reps.length; a++) {
    const { rot, inv } = reps[a];
    const cj = conjugateState(rot, st0);
    if (!cj) continue;
    const mv = solver2.solve(cj, budgetPerAxis, bestLen, tailMax, tailBudget);
    if (mv && mv.length < bestLen) {
      bestLen = mv.length;
      best = mv.map((m) => inv[(m / 3) | 0] * 3 + (m % 3));
      bestAxis = a;
    }
  }
  return { moves: best, length: bestLen, axis: bestAxis };
}
