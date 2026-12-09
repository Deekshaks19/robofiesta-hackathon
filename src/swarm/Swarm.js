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

    this.formation = 'organism';
    this.mode = 'assemble';
    this.breathe = false; this.wave = false;
    this.breatheLevel = 0; this.waveLevel = 0;       // eased 0..1
    this.stiffness = MODES.assemble.stiffness;
    this.transitionTime = Infinity;
    this.swirlBoost = 0;
    this.motionLevel = 0;                            // eased 0..1 webcam motion
    // microphone state (all eased 0..1; independent of motionLevel so the two sensors never override each other)
    this.soundLevel = 0; this.soundBass = 0; this.soundMid = 0; this.soundTreble = 0;
    this.soundBeat = 0;                              // impulse set on each detected beat, decays in ~0.25s
    this.soundRhythm = 0;
    this.soundCool = 0;
    // living-organism state
    this.role = new Uint8Array(maxBots);             // body-part tag per bot (set by the organism formation)
    this.roleVer = 0;                                // bumped when roles change (renderer recolours)
    this.time = 0; this.clock = 0; this.beat = 0;    // clock runs faster while the organism is stimulated
    this.pulseT = new Float32Array(6).fill(-100);    // stimulus ripples travelling outward from the core
    this.pulseS = new Float32Array(6); this.pulseI = 0; this.pulseCool = 0;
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

  // Active ripples as wavefront radii (out R) and amplitudes (out A); returns how many.
  activePulses(time, R, A) {
    let n = 0;
    for (let q = 0; q < 6; q++) {
      const age = time - this.pulseT[q];
      if (age < 0 || age > 4.5) continue;
      const a = this.pulseS[q] * Math.exp(-age / 1.7);
      if (a < 0.02) continue;
      R[n] = age * 13; A[n] = a; n++;
    }
    return n;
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
      this.role.fill(0, 0, this.max);
      FORMATIONS[this.formation](n, t, this.role);
      this.roleVer++;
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
    // webcam motion: rises quickly, relaxes slowly so the swarm settles back smoothly
    const m = input && input.motion ? input.motion.intensity : 0;
    this.motionLevel += (m - this.motionLevel) * ease(m > this.motionLevel ? 7 : 1.8);
    if (this.motionLevel < 0.001) this.motionLevel = 0;
    // microphone: same easing idea; beats are impulses that decay quickly
    const snd = input && input.sound;
    const sl = snd ? snd.level : 0;
    this.soundLevel += (sl - this.soundLevel) * ease(sl > this.soundLevel ? 10 : 2.5);
    this.soundBass += ((snd ? snd.bass : 0) - this.soundBass) * ease(10);
    this.soundMid += ((snd ? snd.mid : 0) - this.soundMid) * ease(10);
    this.soundTreble += ((snd ? snd.treble : 0) - this.soundTreble) * ease(10);
    this.soundRhythm += ((snd ? snd.rhythm : 0) - this.soundRhythm) * ease(3);
    this.soundBeat *= Math.exp(-dt / 0.25);
    if (snd && snd.onset > 0) this.soundBeat = Math.max(this.soundBeat, snd.onset);
    if (this.soundLevel < 0.002) this.soundLevel = 0;
    if (this.soundBass < 0.002) this.soundBass = 0;
    if (this.soundMid < 0.002) this.soundMid = 0;
    if (this.soundTreble < 0.002) this.soundTreble = 0;
    if (this.soundBeat < 0.002) this.soundBeat = 0;
    // organism clock + heartbeat (always running, so it is never static even with the camera/mic off)
    this.time = time;
    this.clock += dt * (1 + 2 * this.motionLevel + 1.2 * this.soundLevel);
    this.beat = Math.pow(0.5 + 0.5 * Math.sin(this.clock * 2.1), 8);
    // detected movement emits ripples that travel from the core to the tips; more motion = more, stronger ripples
    this.pulseCool -= dt;
    if (m > 0.04 && this.pulseCool <= 0) {
      const str = Math.min(1, m * 2.5);
      this.pulseT[this.pulseI] = time; this.pulseS[this.pulseI] = str; this.pulseI = (this.pulseI + 1) % 6;
      this.pulseCool = 0.6 - 0.35 * str;
    }
    // each detected beat sends an energy ripple; sustained loud sound keeps emitting them (shares the 6 ripple slots)
    this.soundCool -= dt;
    if (snd && snd.onset > 0) {
      this.pulseT[this.pulseI] = time; this.pulseS[this.pulseI] = Math.min(1, 0.35 + snd.onset * 0.7); this.pulseI = (this.pulseI + 1) % 6;
      this.soundCool = 0.35;
    } else if (this.soundLevel > 0.55 && this.soundCool <= 0) {
      this.pulseT[this.pulseI] = time; this.pulseS[this.pulseI] = 0.3 + 0.5 * this.soundLevel; this.pulseI = (this.pulseI + 1) % 6;
      this.soundCool = 0.7 - 0.3 * this.soundLevel;
    }
    this.behavior(this, dt, time, input);
  }
}
