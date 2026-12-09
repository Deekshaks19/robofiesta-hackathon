// Core per-bot update: spring toward the (possibly modulated) target + swirl + flow noise
// + pointer repulsion. Mutates swarm.position / swarm.velocity in place; no allocations.
import { MODES } from './modes.js';
import { CONFIG } from '../../core/config.js';

const TAU = Math.PI * 2;

export function springBehavior(swarm, dt, time, input) {
  const { position: p, velocity: v, target: tg, oldTarget: ot, delay, seed, count } = swarm;
  const mode = MODES[swarm.mode];
  const damping = mode.damping, noise = mode.noise;
  const stiffness = swarm.stiffness;
  const swirl = mode.swirl + swarm.swirlBoost * 2.2;
  const tt = swarm.transitionTime;
  const breathe = swarm.breatheLevel, wave = swarm.waveLevel;

  const ptr = input && input.pointer;
  const ptrOn = !!ptr && ptr.strength > 0.01;
  const R = CONFIG.pointerRadius, R2 = R * R;
  const maxSp2 = CONFIG.maxSpeed * CONFIG.maxSpeed;

  for (let i = 0; i < count; i++) {
    const ix = i * 3, iy = ix + 1, iz = ix + 2;
    const s = seed[i];

    // 1. staggered transition: bots keep their old target until their personal delay passes
    const src = tt >= delay[i] ? tg : ot;
    let tx = src[ix], ty = src[iy], tz = src[iz];

    // 2. organic modulators layered on top of any formation
    if (breathe > 0.001) {
      const r = Math.sqrt(tx * tx + ty * ty + tz * tz);
      const f = 1 + 0.16 * breathe * Math.sin(time * 1.4 - r * 0.4 + s * 0.8);
      tx *= f; ty *= f; tz *= f;
    }
    if (wave > 0.001) {
      ty += 1.3 * wave * Math.sin(0.55 * tx + 0.35 * tz - time * 2.4);
      tx += 0.6 * wave * Math.sin(0.5 * ty - time * 1.9);
    }

    // 3. forces
    const k = stiffness * (0.75 + 0.5 * s); // per-bot variation = organic arrival
    let ax = (tx - p[ix]) * k - v[ix] * damping;
    let ay = (ty - p[iy]) * k - v[iy] * damping;
    let az = (tz - p[iz]) * k - v[iz] * damping;

    ax += -p[iz] * swirl * 0.35;
    az += p[ix] * swirl * 0.35;

    const ph = s * TAU;
    ax += Math.sin(p[iy] * 0.9 + time * 0.8 + ph) * noise;
    ay += Math.sin(p[iz] * 0.9 + time * 0.6 + ph * 1.3) * noise;
    az += Math.sin(p[ix] * 0.9 + time * 0.7 + ph * 0.7) * noise;

    // 4. pointer: push bots away from the ray under the cursor (works in 3D, any depth)
    if (ptrOn) {
      const rx = p[ix] - ptr.ox, ry = p[iy] - ptr.oy, rz = p[iz] - ptr.oz;
      const along = rx * ptr.dx + ry * ptr.dy + rz * ptr.dz;
      const px = rx - ptr.dx * along, py = ry - ptr.dy * along, pz = rz - ptr.dz * along;
      const d2 = px * px + py * py + pz * pz;
      if (d2 < R2 && along > 0) {
        const d = Math.sqrt(d2) + 1e-4;
        const fall = 1 - d / R;
        const push = fall * fall * CONFIG.pointerStrength * ptr.strength / d;
        ax += px * push; ay += py * push; az += pz * push;
      }
    }

    let vx = v[ix] + ax * dt, vy = v[iy] + ay * dt, vz = v[iz] + az * dt;
    const sp2 = vx * vx + vy * vy + vz * vz;
    if (sp2 > maxSp2) { const c = CONFIG.maxSpeed / Math.sqrt(sp2); vx *= c; vy *= c; vz *= c; }
    v[ix] = vx; v[iy] = vy; v[iz] = vz;
    p[ix] += vx * dt; p[iy] += vy * dt; p[iz] += vz * dt;
  }
}
