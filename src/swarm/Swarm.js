// Pure simulation state + stepping. Knows nothing about Three.js or the DOM.
import { FORMATIONS } from './formations/index.js';
import { springBehavior } from './behaviors/spring.js';
import { MODES } from './behaviors/modes.js';

export class Swarm {
  constructor(maxBots) {
    this.max = maxBots;
    this.count = 0;
    this.position = new Float32Array(maxBots * 3);
    this.velocity = new Float32Array(maxBots * 3);
    this.target = new Float32Array(maxBots * 3);     // where bots are heading
    this.oldTarget = new Float32Array(maxBots * 3);  // where they were heading before the last change
    this.delay = new Float32Array(maxBots);          // per-bot start delay of the current transition
    this.seed = new Float32Array(maxBots);
    this.dir = new Float32Array(maxBots * 3);        // fixed random outward direction (scatter)
    this.scatterR = new Float32Array(maxBots);
    for (let i = 0; i < maxBots; i++) {
      this.seed[i] = Math.random();
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, ring = Math.sqrt(1 - u * u);
      this.dir[i * 3] = Math.cos(a) * ring; this.dir[i * 3 + 1] = u; this.dir[i * 3 + 2] = Math.sin(a) * ring;
      this.scatterR[i] = 11 + Math.random() * 11;
    }

    this.formation = 'sphere';
    this.mode = 'assemble';
    this.breathe = false; this.wave = false;
    this.breatheLevel = 0; this.waveLevel = 0;       // eased 0..1
    this.stiffness = MODES.assemble.stiffness;
    this.transitionTime = Infinity;
    this.swirlBoost = 0;
    this.behavior = springBehavior;
  }

  setCount(n) {
    n = Math.max(0, Math.min(this.max, Math.floor(n)));
    const p = this.position;
    for (let i = this.count; i < n; i++) {
      // newly activated bots start scattered in a wide shell and fly in
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2;
      const r = 18 + Math.random() * 14, ring = Math.sqrt(1 - u * u);
      p[i * 3] = Math.cos(a) * ring * r;
      p[i * 3 + 1] = u * r;
      p[i * 3 + 2] = Math.sin(a) * ring * r;
      this.velocity[i * 3] = this.velocity[i * 3 + 1] = this.velocity[i * 3 + 2] = 0;
    }
    this.count = n;
    this.retarget(false);
  }

  setFormation(name) {
    if (!FORMATIONS[name]) return;
    this.formation = name;
    this.retarget(true);
  }

  // 'assemble' = form the chosen shape, 'scatter' = burst outward in different directions
  setMode(mode) {
    if (!MODES[mode] || mode === this.mode) return;
    this.mode = mode;
    this.retarget(true);
    if (mode === 'scatter') {
      const v = this.velocity, d = this.dir, s = this.seed;
      for (let i = 0; i < this.count; i++) {
        const kick = 5 + 6 * s[i];
        v[i * 3] += d[i * 3] * kick; v[i * 3 + 1] += d[i * 3 + 1] * kick; v[i * 3 + 2] += d[i * 3 + 2] * kick;
      }
    }
  }

  setBreathe(on) { this.breathe = !!on; }
  setWave(on) { this.wave = !!on; }

  _computeTargets() {
    const n = this.count, t = this.target;
    if (this.mode === 'scatter') {
      for (let i = 0; i < n; i++) {
        const r = this.scatterR[i];
        t[i * 3] = this.dir[i * 3] * r; t[i * 3 + 1] = this.dir[i * 3 + 1] * r; t[i * 3 + 2] = this.dir[i * 3 + 2] * r;
      }
    } else {
      FORMATIONS[this.formation](n, t);
    }
  }

  // animate=true: bots peel off one after another (swept bottom-to-top with randomness) and travel
  // from where they were heading. animate=false (e.g. count change): no stagger.
  retarget(animate) {
    const n = this.count, t = this.target, ot = this.oldTarget, d = this.delay;
    if (animate) {
      // freeze each bot's *effective* target into oldTarget before overwriting
      const tt = this.transitionTime;
      for (let i = 0; i < n; i++) {
        if (tt >= d[i]) { const j = i * 3; ot[j] = t[j]; ot[j + 1] = t[j + 1]; ot[j + 2] = t[j + 2]; }
      }
    }
    this._computeTargets();
    if (!animate) {
      for (let i = 0; i < n * 3; i++) ot[i] = t[i];
      this.transitionTime = Infinity;
      return;
    }
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) { const y = t[i * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
    const span = hi - lo || 1, sweep = MODES[this.mode].sweep, s = this.seed;
    for (let i = 0; i < n; i++) d[i] = sweep * (0.3 * s[i] + 0.7 * ((t[i * 3 + 1] - lo) / span));
    this.transitionTime = 0;
    this.swirlBoost = 1;
  }

  step(dt, time, input) {
    this.transitionTime += dt;
    this.swirlBoost *= Math.exp(-dt / 1.2);
    const ease = (rate) => 1 - Math.exp(-dt * rate);
    this.breatheLevel += ((this.breathe ? 1 : 0) - this.breatheLevel) * ease(2.5);
    this.waveLevel += ((this.wave ? 1 : 0) - this.waveLevel) * ease(2.5);
    this.stiffness += (MODES[this.mode].stiffness - this.stiffness) * ease(this.mode === 'assemble' ? 2.2 : 6);
    this.behavior(this, dt, time, input);
  }
}
