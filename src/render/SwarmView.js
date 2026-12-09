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
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.9, roughness: 0.28 });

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
    const c = new THREE.Color();
    for (let i = 0; i < max; i++) {
      // dark steel with a cyan-to-violet tint per bot
      c.setHSL(0.54 + swarm.seed[i] * 0.12, 0.35, 0.34 + swarm.seed[i] * 0.2);
      this.baseColor.set([c.r, c.g, c.b], i * 3);
    }
  }

  update() {
    const { swarm, mesh } = this;
    const n = swarm.count;
    const p = swarm.position, v = swarm.velocity, seed = swarm.seed;
    const m = mesh.instanceMatrix.array, col = mesh.instanceColor.array;
    const hd = this.heading, base = this.baseColor;
    const size = CONFIG.botSize;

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

      // fast bots glow brighter/whiter
      const k = Math.min(speed * 0.07, 0.9);
      col[i3] = base[i3] + k * 0.3;
      col[i3 + 1] = base[i3 + 1] + k * 0.7;
      col[i3 + 2] = base[i3 + 2] + k * 0.9;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }
}
