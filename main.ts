// Solver entry for make.fun's rubiks-cube-solver-01-run-20261129.
//
// One run answers the whole set: it reads /input/<id>/cube.txt for every instance, solves
// each cube, and writes the move string that solves it to /output/<id>/solution.txt.
//
// Determinism: the search budgets by node count, not by the clock, so two executions of
// the same set write the same bytes. The wall budget of one run is 60 seconds over all
// ten instances; PER_CUBE below is sized so the full set finishes with wall to spare.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Solver, moveName, fromFacelets } from './solver.mjs';
import { faceletPerms, conjugateState, faceMaps, mapMove } from './conjugate.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The search runs the cube itself; the conjugate machinery stays available for the extra
// views, which the budget can name here. One view — the cube as drawn.
const ROTATIONS = faceletPerms().slice(0, 1).map((p) => ({ p, ...faceMaps(p) }));

// Node budget: per cube, per conjugate. The count, not the clock, keeps the runs identical.
const PER_CUBE = 12_000_000;

const solver = new Solver();

for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const st = fromFacelets(facelets);
  if (st === null) throw new Error(`${id}/cube.txt names no cube`);
  const per = (PER_CUBE / ROTATIONS.length) | 0;
  let best = null, bestLen = 99;
  for (const { p, fwd, inv } of ROTATIONS) {
    const cst = fromFacelets(conjugateState(p, fwd, facelets));
    const moves = solver.solve(cst, per, 14, bestLen);
    if (moves !== null && moves.length < bestLen) {
      bestLen = moves.length;
      best = moves.map((m) => mapMove(inv, m));
    }
  }
  if (best === null) throw new Error(`${id}: no solution found`);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), best.map(moveName).join(' ') + '\n');
}
