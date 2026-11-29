// Whole-cube rotations as facelet permutations, for conjugating a cube before the search.
// A proper rotation g maps a state's stickers to stickers; a solution of the rotated state
// maps back move by move (face g(F), same power). Sixteen rotations keep the UD-slice edge
// set a set, so the two-phase scheme stays valid on every conjugate.

const FACES = 'URFDLB';

// (position, outward normal) of each facelet slot, from the checker's net.
function slots() {
  const out = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [c - 1, 1, r - 1], n: [0, 1, 0] });   // U
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [1, 1 - r, 1 - c], n: [1, 0, 0] });   // R
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [c - 1, 1 - r, 1], n: [0, 0, 1] });   // F
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [c - 1, -1, 1 - r], n: [0, -1, 0] });// D
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [-1, 1 - r, c - 1], n: [-1, 0, 0] });// L
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push({ p: [1 - c, 1 - r, -1], n: [0, 0, -1] });// B
  return out;
}
const SLOT = slots();
const key = (p, n) => p.join(',') + '|' + n.join(',');
const SLOT_AT = new Map(SLOT.map((s, i) => [key(s.p, s.n), i]));

// The 16 proper rotations that keep the UD-slice edge set a set: the four turns about the
// UD axis, times the three half turns about the x, y and z axes (identity among them).
function rotMats() {
  const mats = [];
  const mul = (a, b) => a.map((row) => row.map((_, j) => row.reduce((s, v, k) => s + v * b[k][j], 0)));
  const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const Ry = (k) => { // 90k about +y
    let m = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let i = 0; i < k; i++) m = mul(m, [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]);
    return m;
  };
  const Rx = [[1, 0, 0], [0, 0, -1], [0, 1, 0], [0, 0, 0]]; // placeholder, built below
  const Mx = [[1, 0, 0], [0, 0, -1], [0, 1, 0]];            // 90 about +x
  const Mx2 = mul(Mx, Mx);                                   // 180 about x
  const Mz2 = [[-1, 0, 0], [0, -1, 0], [0, 0, 1]];           // 180 about z
  for (let k = 0; k < 4; k++) {
    const ry = Ry(k);
    mats.push(ry);
    mats.push(mul(Mx2, ry));
    mats.push(mul(Mz2, ry));
    mats.push(mul(mul(Mx2, Mz2), ry));
  }
  void I; void Rx;
  return mats;
}

/** perm[i] = j: the sticker at slot i lands on slot j under the rotation. */
export function faceletPerms() {
  const apply = (m, v) => m.map((row) => row.reduce((s, x, k) => s + x * v[k], 0));
  const perms = [];
  for (const m of rotMats()) {
    const perm = new Int8Array(54);
    const target = new Map();
    for (let i = 0; i < 54; i++) {
      const s = SLOT[i];
      const np = apply(m, s.p), nn = apply(m, s.n);
      target.set(i, SLOT_AT.get(key(np, nn)));
    }
    // sticker at i moves to slot target.get(i): the rotated string reads rfs[target[i]] = fs[i]
    for (let i = 0; i < 54; i++) perm[i] = target.get(i);
    perms.push(perm);
  }
  return perms;
}

/** The rotated facelet string. */
export function rotateFacelets(perm, fs) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[perm[i]] = fs[i];
  return out.join('');
}

/** A move under the rotation: the rotated face keeps the power. */
export function mapMove(invFaceMap, m) {
  const face = (m / 3) | 0, power = m % 3;
  return invFaceMap[face] * 3 + power;
}

/** For a rotation permutation, which face does each face's sticker land on. */
export function faceMaps(perm) {
  const fwd = new Array(6), inv = new Array(6);
  for (let fi = 0; fi < 6; fi++) {
    // the centre sticker of face fi (slot 9*fi + 4) lands on some face's centre
    const to = perm[9 * fi + 4];
    fwd[fi] = (to / 9) | 0;
  }
  for (let fi = 0; fi < 6; fi++) inv[fwd[fi]] = fi;
  return { fwd, inv };
}

/** The conjugated state: stickers permuted, colours relabelled so the centres sit home. */
export function conjugateState(perm, fwd, fs) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    const colour = FACES.indexOf(fs[i]);
    const faceOfColour = colour < 0 ? -1 : fwd[colour];
    out[perm[i]] = faceOfColour < 0 ? fs[i] : FACES[faceOfColour];
  }
  return out.join('');
}
