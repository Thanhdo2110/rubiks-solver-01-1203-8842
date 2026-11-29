// Solver entry for make.fun's rubiks-cube-solver-01: reads every instance's cube.txt and
// writes /output/<id>/solution.txt with a move string that solves it, as short as the
// search budget allows. The whole run budgets by node count, never by the clock, so two
// runs of the same set answer with the same bytes. One wall budget of 60 seconds covers
// all ten instances; the node budget below is sized to finish well inside it.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Solver, moveName, fromFacelets } from './solver.mjs';
import { rotations24, conjugateState, axisReps, invOf } from './sandwich3.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Three axis representatives: the UD two-phase scheme, and its conjugates for the RL and
// FB axes. A solution through any axis's G1 shows up under the matching conjugation.
const AXES = axisReps();

// Node budget: per cube, per axis. Sized so the full set finishes with wall to spare
// even on a slow box; the count, not the clock, keeps the two runs identical.
const PER_CUBE = 36_000_000;

const solver = new Solver();

for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const st = fromFacelets(facelets);
  if (st === null) throw new Error(`${id}/cube.txt names no cube`);
  // the first axis runs with no incumbent and needs the deepest enumeration
  const perFirst = (PER_CUBE * 0.5) | 0;
  const perRest = ((PER_CUBE - perFirst) / (AXES.length - 1)) | 0;
  let best = null, bestLen = 99;
  for (let ai = 0; ai < AXES.length; ai++) {
    const { rot, inv } = AXES[ai];
    const per = ai === 0 ? perFirst : perRest;
    const cst = conjugateState(rot, st);
    if (cst === null) throw new Error(`${id}: conjugation produced no cube`);
    const moves = solver.solve(cst, per, 14, bestLen);
    if (moves !== null && moves.length < bestLen) {
      bestLen = moves.length;
      best = moves.map((m) => inv[(m / 3) | 0] * 3 + (m % 3));
    }
  }
  if (best === null) throw new Error(`${id}: no solution found`);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), best.map(moveName).join(' ') + '\n');
}
