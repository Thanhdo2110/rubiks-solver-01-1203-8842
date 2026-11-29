// Local test of the solver against the practice set, scored like the kit's scorer.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Solver, moveName, parseMoves, applyMoves, fromFacelets } from './solver.mjs';

const kitDir = 'C:/Users/ad/Downloads/makefunv2/rubiks/rubiks-cube-solver-01-run-20261129-kit';
const practiceDir = join(kitDir, 'practice/input');
const ref = JSON.parse(readFileSync(join(kitDir, 'practice/reference/manifest.json'), 'utf8'));
const keyById = new Map(ref.instances.map((x) => [x.id, x.key]));

const t0 = performance.now();
const solver = new Solver();
console.log('init ms:', (performance.now() - t0).toFixed(0));

let totalScore = 0, totalNodes = 0;
const t1 = performance.now();
for (const id of readdirSync(practiceDir).sort()) {
  const facelets = readFileSync(join(practiceDir, id, 'cube.txt'), 'utf8').trim();
  const st = fromFacelets(facelets);
  if (!st) { console.log(id, 'BAD FACELETS'); continue; }
  const key = keyById.get(id);
  const budget = Number(process.argv[2] ?? 5_000_000);
  const par = key ? key.par : 14;
  const s0 = performance.now();
  const moves = solver.solve(st, budget, par);
  const ms = performance.now() - s0;
  if (moves === null) { console.log(id, 'NO SOLUTION'); continue; }
  // verify: replay on the facelet state
  const back = applyMoves(st, moves);
  const solved = back.cp.every((v, i) => v === i) && back.co.every((v) => v === 0)
    && back.ep.every((v, i) => v === i) && back.eo.every((v) => v === 0);
  const L = moves.length;
  const pts = solved ? 200 + 800 * Math.min(1, par / L) ** 2 : 0;
  totalScore += pts;
  console.log(id, 'L=' + L, 'par=' + par, solved ? 'OK' : 'WRONG', 'score=' + pts.toFixed(0), 'ms=' + ms.toFixed(0), 'nodes=' + solver.nodes);
  if (!solved) console.log('  moves:', moves.map(moveName).join(' '));
}
console.log('total score:', (totalScore * 100).toFixed(0), 'of 1,000,000 | wall', (performance.now() - t1).toFixed(0) + 'ms');
