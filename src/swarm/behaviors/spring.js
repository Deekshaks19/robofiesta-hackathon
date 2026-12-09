// Core per-bot update: spring toward the (possibly modulated) target + swirl + flow noise
// + pointer repulsion. Mutates swarm.position / swarm.velocity in place; no allocations.
import { MODES } from './modes.js';
import { CONFIG } from '../../core/config.js';

const TAU = Math.PI * 2;
// organism roles: 1 core, 2-4 rings, 5-6 membrane, 7 tendrils (see formations/index.js). Spin in rad/s about Y.
const SPIN = [0, 0, 0.6, -0.45, 0.8, -0.12, 0.09, 0];
const PR = new Float32Array(6), PA = new Float32Array(6); // active ripple radii / amplitudes

export function springBehavior(swarm, dt, time, input) {
  const { position: p, velocity: v, target: tg, oldTarget: ot, delay, seed, count } = swarm;
  const mode = MODES[swarm.mode];
  const damping = mode.damping;
  // Raw motion for moderate hand movement is only ~0.1-0.3, so apply a sqrt curve to make it clearly visible.
  // 0 stays 0 (identical to previous behaviour).
  const motion = Math.min(1, Math.sqrt(swarm.motionLevel) * 1.25);
  // Microphone (independent of webcam; additive, each term capped so both together stay organic).
  // snd: perceptual level (low sound is already visible); loud: 0 until fairly loud; others are band energies / beat impulse.
  const snd = Math.min(1, Math.sqrt(swarm.soundLevel));
  const lv = swarm.soundLevel, loud = lv <= 0.5 ? 0 : Math.min(1, (lv - 0.5) * 2);
  const bass = Math.min(1, swarm.soundBass * 2), mid = Math.min(1, swarm.soundMid * 2.5), treb = Math.min(1, swarm.soundTreble * 3);
  const sbeat = swarm.soundBeat * (1 + 0.4 * swarm.soundRhythm); // rhythmic sound hits a little harder
  // The organism keeps its anatomy while stimulated (ripples/sway/glow carry the reaction), so it gets less raw noise.
  const lively = swarm.formation === 'organism' && swarm.mode === 'assemble';
  const noise = mode.noise * (1 + (lively ? 3 : 10) * motion + (lively ? 2.2 : 4) * snd);
  const stiffness = swarm.stiffness * (1 - (lively ? 0.3 : 0.6) * motion) * (1 - (lively ? 0.12 : 0.25) * snd); // looser formation so bots can be stirred
  const swirl = mode.swirl + swarm.swirlBoost * 2.2 + motion * 4;
  const expand = 0.45 * motion; // formation swells outward with movement
  const sExpand = 0.2 * loud + 0.12 * sbeat; // loud sound / beats swell the whole body (smooth, no jitter)
  const tt = swarm.transitionTime;
  const breathe = swarm.breatheLevel, wave = swarm.waveLevel;
  const org = swarm.mode === 'assemble', roles = swarm.role, clock = swarm.clock, beat = swarm.beat;
  const np = swarm.activePulses(time, PR, PA);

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

    // 2a. organism anatomy: each body part moves differently (all driven by the stimulus-accelerated clock)
    const role = org ? roles[i] : 0;
    if (role) {
      let spin = SPIN[role];
      if (role === 1) spin = (s > 0.5 ? 1 : -1) * (0.5 + 1.2 * s); // core churns in both directions
      if (spin !== 0) {
        const a = clock * spin, c = Math.cos(a), sn = Math.sin(a), x = tx * c + tz * sn;
        tz = -tx * sn + tz * c; tx = x;
      }
      if (role === 1) {
        const cb = 1 + 0.25 * beat + 0.5 * motion + 0.3 * bass + 0.25 * sbeat; tx *= cb; ty *= cb; tz *= cb;
      } else if (role < 5) { // rings flex and wobble
        const rb = 1 + 0.08 * beat + 0.25 * motion + 0.1 * mid + 0.1 * sbeat; tx *= rb; tz *= rb;
        ty += (0.25 + 0.6 * motion + 0.7 * mid + 0.3 * snd) * Math.sin(clock * 2 + tx * 0.8 + tz * 0.8);
      } else if (role < 7) { // membrane bell contracts and relaxes
        const bp = Math.sin(clock * 1.6 - ty * 0.15), k2 = 1 + 0.07 * bp * (1 + 1.5 * motion + 2.5 * mid + 0.8 * snd) + 0.07 * sbeat;
        tx *= k2; tz *= k2; ty *= 1 - 0.05 * bp;
      } else { // tendrils: travelling sway, bigger toward the tips and when stimulated
        const q = Math.min(1, Math.sqrt(tx * tx + ty * ty + tz * tz) / 9);
        const ph = clock * 0.9 + tx * 0.31 + ty * 0.23 + tz * 0.27;
        const A = (0.35 + 1.9 * q * q) * (1 + 2.5 * motion + 1.8 * mid + 1.2 * treb + 0.8 * sbeat);
        tx += A * Math.sin(ph); tz += A * Math.cos(ph * 0.9 + 1.3); ty += 0.45 * A * Math.sin(ph * 1.3 + 0.7);
      }
    }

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

    // heartbeat ripple (always on) + motion swell + stimulus ripples travelling outward from the core
    {
      const r = Math.sqrt(tx * tx + ty * ty + tz * tz);
      let f = 1 + 0.035 * Math.pow(0.5 + 0.5 * Math.sin(clock * 2.1 - r * 0.3), 3)
        + expand * (0.6 + 0.4 * Math.sin(time * 5 + s * TAU)) + sExpand;
      for (let q = 0; q < np; q++) { const d = (r - PR[q]) / 2.4; f += 0.22 * PA[q] * Math.exp(-d * d); }
      tx *= f; ty *= f; tz *= f;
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
