// Formations are pure functions: (count, out) -> fills `out` (Float32Array, 3*count)
// with one target point per bot. No rendering or Three.js knowledge.
import { CONFIG } from '../../core/config.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const TAU = Math.PI * 2;
const frac = (x) => x - Math.floor(x);
// R2 low-discrepancy sequence constants: evenly fills a square without a visible grid.
const R2A = 0.7548776662466927, R2B = 0.5698402909980532;
// linear scale (length) and area scale relative to the reference count
const lin = (count) => Math.sqrt(count / CONFIG.sphereRefCount);

function sphere(count, out) {
  const r = CONFIG.sphereRefRadius * lin(count);
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const ring = Math.sqrt(1 - y * y);
    const a = i * GOLDEN_ANGLE;
    out[i * 3] = Math.cos(a) * ring * r;
    out[i * 3 + 1] = y * r;
    out[i * 3 + 2] = Math.sin(a) * ring * r;
  }
}

// Loose volumetric ball.
function cloud(count, out) {
  const r = CONFIG.sphereRefRadius * 1.6 * Math.cbrt(count / CONFIG.sphereRefCount);
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const ring = Math.sqrt(1 - y * y);
    const a = i * GOLDEN_ANGLE;
    const d = Math.cbrt(frac(i * 0.618034) * 0.9 + 0.1) * r;
    out[i * 3] = Math.cos(a) * ring * d;
    out[i * 3 + 1] = y * d;
    out[i * 3 + 2] = Math.sin(a) * ring * d;
  }
}

function torus(count, out) {
  const R = CONFIG.sphereRefRadius * lin(count) * 0.85;
  const tube = R * 0.38;
  for (let i = 0; i < count; i++) {
    const u = i * GOLDEN_ANGLE * 3.0;
    const v = i * GOLDEN_ANGLE;
    const w = R + tube * Math.cos(v);
    out[i * 3] = w * Math.cos(u);
    out[i * 3 + 1] = tube * Math.sin(v);
    out[i * 3 + 2] = w * Math.sin(u);
  }
}

// Hollow cube: points spread evenly over the six faces.
function cube(count, out) {
  const h = 6.4 * lin(count);
  for (let i = 0; i < count; i++) {
    const face = i % 6, k = (i / 6) | 0;
    const a = (frac(k * R2A + 0.5) * 2 - 1) * h;
    const b = (frac(k * R2B + 0.5) * 2 - 1) * h;
    let x, y, z;
    switch (face) {
      case 0: x = h; y = a; z = b; break;
      case 1: x = -h; y = a; z = b; break;
      case 2: x = a; y = h; z = b; break;
      case 3: x = a; y = -h; z = b; break;
      case 4: x = a; y = b; z = h; break;
      default: x = a; y = b; z = -h;
    }
    out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z;
  }
}

// Double helix (DNA-style) with thickened strands and rungs between them.
function helix(count, out) {
  const s = lin(count);
  const R = 4.6 * s, H = 24 * s, turns = 3.5;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const ang = t * turns * TAU;
    const y = (t - 0.5) * H;
    const jx = (frac(i * R2A) - 0.5) * 0.9, jz = (frac(i * R2B) - 0.5) * 0.9;
    let x, z;
    if (i % 8 === 0) { // rung: point on the line between the two strands
      const w = frac(i * 0.61803);
      const x0 = Math.cos(ang) * R, z0 = Math.sin(ang) * R;
      x = x0 + (-x0 - x0) * w; z = z0 + (-z0 - z0) * w;
    } else {
      const sg = i & 1 ? Math.PI : 0;
      x = Math.cos(ang + sg) * R + jx; z = Math.sin(ang + sg) * R + jz;
    }
    out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z;
  }
}


// ---- LIVING ORGANISM (default) -------------------------------------------------------------
// A procedural bioluminescent creature: dense energy core, three tilted orbital rings, two
// layered lumpy/frilled membrane domes (a pulsing "bell") and branching, curling tendrils that
// trail below. `role` receives a per-bot tag so the behaviour/renderer can animate each part:
//   1 core | 2-4 rings | 5-6 membrane layers | 7 tendrils
const hash = (n) => frac(Math.sin(n * 12.9898 + 78.233) * 43758.5453);

function organism(count, out, role) {
  const s = lin(count);
  const e1 = Math.floor(count * 0.09), e2 = e1 + Math.floor(count * 0.14), e3 = e2 + Math.floor(count * 0.25);
  const put = (i, x, y, z, r) => { out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z; if (role) role[i] = r; };

  // tendril skeletons
  const K = 14, TL = [], bas = [];
  for (let k = 0; k < K; k++) {
    const az = k * GOLDEN_ANGLE + 0.4;
    const el = k % 5 === 0 ? 0.55 : -0.15 - 0.9 * hash(k + 3); // most hang downward, a few reach up
    const dx = Math.cos(el) * Math.cos(az), dy = Math.sin(el), dz = Math.cos(el) * Math.sin(az);
    let ux = -dz, uz = dx; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul; // u = dir x up (horizontal)
    const vx = dy * uz, vy = dz * ux - dx * uz, vz = -dy * ux;                      // v = dir x u
    bas.push({ dx, dy, dz, ux, uy: 0, uz, vx, vy, vz, L: (7.2 + 3.6 * hash(k + 9)) * s,
      A: (1.2 + 1.5 * hash(k + 5)) * s, f: 2.2 + 2 * hash(k + 1), ph: hash(k + 2) * TAU });
  }
  const curve = (b, t, o) => { // point on tendril k at t in 0..1
    const w = b.f * t * 3 + b.ph, c = Math.cos(w) * b.A * t, sn = Math.sin(w) * b.A * t;
    o[0] = b.dx * b.L * t + b.ux * sn + b.vx * c;
    o[1] = b.dy * b.L * t + b.uy * sn + b.vy * c - 1.8 * s * t * t; // gravity droop
    o[2] = b.dz * b.L * t + b.uz * sn + b.vz * c;
  };
  const P = [0, 0, 0], Q = [0, 0, 0];
  const nT = Math.max(1, count - e3), per = nT / K;
  const TX = [0.45, 1.25, -0.8], TZ = [0.0, 0.7, -1.0];

  for (let i = 0; i < count; i++) {
    if (i < e1) { // core: dense glowing ball, centre-weighted
      const y = 1 - (2 * (i + 0.5)) / e1, ring = Math.sqrt(1 - y * y), a = i * GOLDEN_ANGLE;
      const d = 1.9 * s * Math.pow(frac(i * R2A + 0.3), 0.55);
      put(i, Math.cos(a) * ring * d, y * d, Math.sin(a) * ring * d, 1);
    } else if (i < e2) { // orbital rings, tilted differently
      const j = i - e1, k = j % 3, a = frac(((j / 3) | 0) * R2A + k * 0.33) * TAU;
      const rho = (3.3 + 1.2 * k) * s + (hash(j) - 0.5) * 0.35 * s;
      let x = rho * Math.cos(a), y = (hash(j + 7) - 0.5) * 0.3 * s, z = rho * Math.sin(a);
      const cx = Math.cos(TX[k]), sx = Math.sin(TX[k]), cz = Math.cos(TZ[k]), sz = Math.sin(TZ[k]);
      const y1 = y * cx - z * sx; z = y * sx + z * cx;
      put(i, x * cz - y1 * sz, x * sz + y1 * cz, z, 2 + k);
    } else if (i < e3) { // membrane: two lumpy domes with a frilled rim
      const j = i - e2, layer = j & 1, m = j >> 1, half = Math.max(1, (e3 - e2) >> 1);
      const yy = 1 - ((m + 0.5) / half) * 1.3, ring = Math.sqrt(Math.max(0, 1 - yy * yy)), a = m * GOLDEN_ANGLE;
      const dx = Math.cos(a) * ring, dz = Math.sin(a) * ring;
      const lump = 1 + 0.14 * Math.sin(dx * 3.1 + 1.3) * Math.sin(dz * 2.7 + 0.4) + 0.1 * Math.sin(yy * 4 + dx * 2);
      const frill = yy < 0.05 ? 0.16 * Math.cos(9 * a) * Math.min(1, (0.05 - yy) / 0.3) : 0;
      const r = (layer ? 8.4 : 6.3) * s * lump * (1 + frill);
      put(i, dx * r, yy * r * 0.85 + 1.2 * s, dz * r, 5 + layer);
    } else { // tendrils with sub-branches
      const j = i - e3, k = j % K, idx = (j / K) | 0, b = bas[k];
      const th = hash(j + 4) * TAU, cth = Math.cos(th), sth = Math.sin(th);
      if (hash(j + 1) < 0.38) { // branch off the tendril
        const bi = Math.floor(hash(j + 2) * 3), t0 = 0.28 + 0.2 * bi, tau = frac(idx * R2B + bi * 0.31);
        curve(b, t0, P);
        const bp = hash(k * 7 + bi) * TAU, cb = Math.cos(bp), sb = Math.sin(bp);
        let ex = b.dx * 0.6 + (b.ux * cb + b.vx * sb) * 0.9, ey = b.dy * 0.6 + (b.uy * cb + b.vy * sb) * 0.9,
            ez = b.dz * 0.6 + (b.uz * cb + b.vz * sb) * 0.9;
        const el = Math.hypot(ex, ey, ez) || 1, L2 = b.L * 0.4 * (1 - 0.2 * bi);
        ex /= el; ey /= el; ez /= el;
        const c1 = Math.sin(tau * 5 + k) * 0.5 * s * tau, c2 = Math.cos(tau * 5 + bi) * 0.5 * s * tau, jr = 0.1 * s;
        put(i, P[0] + ex * L2 * tau + b.ux * c1 + b.vx * c2 + jr * cth,
               P[1] + ey * L2 * tau + b.uy * c1 + b.vy * c2 - 0.8 * s * tau * tau + jr * sth,
               P[2] + ez * L2 * tau + b.uz * c1 + b.vz * c2 + jr * (cth - sth) * 0.7, 7);
      } else {
        const t = 0.08 + 0.92 * Math.pow((idx + 0.5) / per, 1.15), jr = (0.12 + 0.25 * (1 - t)) * s;
        curve(b, t, P);
        put(i, P[0] + (b.ux * cth + b.vx * sth) * jr, P[1] + (b.uy * cth + b.vy * sth) * jr,
               P[2] + (b.uz * cth + b.vz * sth) * jr, 7);
      }
    }
  }
}

export const FORMATIONS = { organism, sphere, cube, helix, torus, cloud };
export const FORMATION_NAMES = Object.keys(FORMATIONS);
