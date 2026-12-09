// Renders a Swarm with ONE InstancedMesh (one draw call for all bots).
// Read-only consumer of swarm.position / swarm.velocity.
import * as THREE from './three.js';
import { CONFIG } from '../core/config.js';

export class SwarmView {
  constructor(scene, swarm) {
    this.swarm = swarm;
    const max = swarm.max;

    // Compact rounded capsule pointing along +Z: a tiny pill-shaped microbot.
    const geo = new THREE.CapsuleGeometry(0.34, 0.5, 3, 10);
    geo.rotateX(Math.PI / 2);
    // Unlit + additive: overlapping particles accumulate light, so dense regions (the core) glow like bioluminescence.
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });

    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; // instances move; bounding sphere would be stale
    scene.add(this.mesh);

    // render-side state: stable heading (so idle bots don't flicker) and base colours
    this.heading = new Float32Array(max * 3);
    for (let i = 0; i < max; i++) this.heading[i * 3 + 2] = 1;
    this.baseColor = new Float32Array(max * 3);
    this.roleVer = -1;
    this.PR = new Float32Array(6); this.PA = new Float32Array(6);
  }

  // Colour per body part: hot white-cyan core, electric-blue rings, violet membranes, cyan-blue tendrils.
  _recolor() {
    const { swarm, baseColor } = this, c = new THREE.Color();
    // [hue, hueSpread, saturation, lightness]
    const P = [[0.54, 0.12, 0.35, 0.3], [0.5, 0.04, 0.7, 0.7], [0.58, 0.03, 0.95, 0.55], [0.6, 0.03, 0.95, 0.55],
      [0.56, 0.03, 0.95, 0.55], [0.74, 0.05, 0.75, 0.42], [0.68, 0.05, 0.8, 0.46], [0.52, 0.07, 0.95, 0.42]];
    for (let i = 0; i < swarm.max; i++) {
      const q = P[swarm.role[i]] || P[0], s = swarm.seed[i];
      c.setHSL(q[0] + s * q[1], q[2], q[3] * (0.85 + 0.3 * s));
      baseColor[i * 3] = c.r; baseColor[i * 3 + 1] = c.g; baseColor[i * 3 + 2] = c.b;
    }
    this.roleVer = swarm.roleVer;
  }

  update() {
    const { swarm, mesh } = this;
    const n = swarm.count;
    const p = swarm.position, v = swarm.velocity, seed = swarm.seed;
    const m = mesh.instanceMatrix.array, col = mesh.instanceColor.array;
    const hd = this.heading, base = this.baseColor;
    const size = CONFIG.botSize;
    if (this.roleVer !== swarm.roleVer) this._recolor();
    const roles = swarm.role, beat = swarm.beat, mot = Math.min(1, Math.sqrt(swarm.motionLevel) * 1.25);
    const np = swarm.activePulses(swarm.time, this.PR, this.PA), PR = this.PR, PA = this.PA;
    const org = swarm.mode === 'assemble';
    // microphone: band energies + beat impulse drive glow per body part
    const sl = swarm.soundLevel, sBass = Math.min(1, swarm.soundBass * 2), sMid = Math.min(1, swarm.soundMid * 2.5);
    const sTreb = Math.min(1, swarm.soundTreble * 3), sBeat = swarm.soundBeat;
    const sLoud = sl <= 0.5 ? 0 : Math.min(1, (sl - 0.5) * 2), sSnd = Math.min(1, Math.sqrt(sl));

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const vx = v[i3], vy = v[i3 + 1], vz = v[i3 + 2];
      const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);

      if (speed > 0.15) {
        const inv = 1 / speed;
        // smooth heading toward velocity direction
        hd[i3] += (vx * inv - hd[i3]) * 0.25;
        hd[i3 + 1] += (vy * inv - hd[i3 + 1]) * 0.25;
        hd[i3 + 2] += (vz * inv - hd[i3 + 2]) * 0.25;
      }
      let zx = hd[i3], zy = hd[i3 + 1], zz = hd[i3 + 2];
      const zl = 1 / (Math.sqrt(zx * zx + zy * zy + zz * zz) || 1);
      zx *= zl; zy *= zl; zz *= zl;

      // x = normalize(up x z), y = z x x   (up = +Y)
      let xx = zz, xy = 0, xz = -zx;
      let xl = Math.sqrt(xx * xx + xz * xz);
      if (xl < 1e-4) { xx = 1; xz = 0; xl = 1; }
      xx /= xl; xz /= xl;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;

      const s = size * (0.8 + 0.5 * seed[i]);
      const sz = s * (1 + Math.min(speed * 0.025, 0.3)); // slight stretch when fast, stays compact
      const o = i * 16;
      m[o] = xx * s; m[o + 1] = xy * s; m[o + 2] = xz * s; m[o + 3] = 0;
      m[o + 4] = yx * s; m[o + 5] = yy * s; m[o + 6] = yz * s; m[o + 7] = 0;
      m[o + 8] = zx * sz; m[o + 9] = zy * sz; m[o + 10] = zz * sz; m[o + 11] = 0;
      m[o + 12] = p[i3]; m[o + 13] = p[i3 + 1]; m[o + 14] = p[i3 + 2]; m[o + 15] = 1;

      // glow: heartbeat + stimulus. Core flares with each beat, tendril tips brighten, ripples light up as they pass.
      const role = roles[i];
      let g = 0.75, r = 0;
      if (role || np) r = Math.sqrt(p[i3] * p[i3] + p[i3 + 1] * p[i3 + 1] + p[i3 + 2] * p[i3 + 2]);
      if (org) {
        if (role === 1) g = 0.9 + 0.9 * beat + 1.6 * mot + 1.2 * sBass + 1.0 * sBeat + 0.5 * sSnd;
        else if (role >= 2 && role <= 4) g = 0.9 + 0.5 * beat + 1.0 * mot + 0.8 * sMid + 0.6 * sBeat + 0.3 * sSnd;
        else if (role >= 5 && role <= 6) g = 0.55 + 0.35 * beat + 1.0 * mot + 0.9 * sMid + 0.6 * sBeat + 0.3 * sSnd;
        else if (role === 7) g = 0.7 + 0.6 * Math.min(1, r / 9) + 0.2 * beat + 1.1 * mot + 0.9 * sTreb + 0.5 * sBeat + 0.3 * sSnd;
      }
      if (org) g += 0.4 * sLoud; // loud sound brightens everything
      for (let q = 0; q < np; q++) { const d = (r - PR[q]) / 2.4; g += 1.6 * PA[q] * Math.exp(-d * d); }
      if (g > 3.6) g = 3.6; // cap so combined sensors never blow out to white
      const k = Math.min(speed * 0.05, 0.6);
      col[i3] = base[i3] * g + k * 0.2;
      col[i3 + 1] = base[i3 + 1] * g + k * 0.5;
      col[i3 + 2] = base[i3 + 2] * g + k * 0.7;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }
}
