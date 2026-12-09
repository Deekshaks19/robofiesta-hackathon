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

export const FORMATIONS = { sphere, cube, helix, torus, cloud };
export const FORMATION_NAMES = Object.keys(FORMATIONS);
