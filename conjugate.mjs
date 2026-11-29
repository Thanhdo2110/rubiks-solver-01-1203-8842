// Whole-cube rotations as facelet permutations, for conjugating a cube before the search.
//
// A proper rotation g moves every sticker to a new slot; solving the rotated cube with
// faces relabelled by g gives a solution of the original, move by move (face g(F), same
// power). Sixteen of the 24 rotations keep the UD-slice edge set a set — the four turns
// about the UD axis times the three half turns about x, y and z — so the two-phase scheme
// stays valid on every conjugate this module produces.

const FACES = 'URFDLB';

// (position, outward normal) of each of the 54 facelet slots, read off the checker's net.
// U and D run left-to-right then top-to-bottom in the cube's frame; the four side faces
// unwind around it in the URFDLB order.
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

// The 16 rotation matrices: R_y^k composed with each of the four half-turn cosets
// {I, Rx2, Rz2, Rx2Rz2}, k = 0..3. Identity is the first one.
function rotMats() {
  const mats = [];
  const mul = (a, b) => a.map((row) => row.map((_, j) => row.reduce((s, v, k) => s + v * b[k][j], 0)));
  const Ry = (k) => { // 90k about +y
    let m = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let i = 0; i < k; i++) m = mul(m, [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]);
    return m;
  };
  const Mx2 = mul([[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]]); // 180 about x
  const Mz2 = [[-1, 0, 0], [0, -1, 0], [0, 0, 1]];                                        // 180 about z
  for (let k = 0; k < 4; k++) {
    const ry = Ry(k);
    mats.push(ry);
    mats.push(mul(Mx2, ry));
    mats.push(mul(Mz2, ry));
    mats.push(mul(mul(Mx2, Mz2), ry));
  }
  return mats;
}

/** perm[i] = j: the sticker at slot i lands on slot j under the rotation. */
export function faceletPerms() {
  const apply = (m, v) => m.map((row) => row.reduce((s, x, k) => s + x * v[k], 0));
  const perms = [];
  for (const m of rotMats()) {
    // where each slot goes under the rotation
    const target = new Map();
    for (let i = 0; i < 54; i++) {
      const s = SLOT[i];
      target.set(i, SLOT_AT.get(key(apply(m, s.p), apply(m, s.n))));
    }
    // the rotated string reads rfs[target[i]] = fs[i]
    const perm = new Int8Array(54);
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

/** For a rotation permutation, which face each face's stickers land on (and the inverse). */
export function faceMaps(perm) {
  const fwd = new Array(6), inv = new Array(6);
  for (let fi = 0; fi < 6; fi++) {
    // the centre sticker of face fi (slot 9*fi + 4) lands on some face's centre
    fwd[fi] = ((perm[9 * fi + 4] / 9) | 0);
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
