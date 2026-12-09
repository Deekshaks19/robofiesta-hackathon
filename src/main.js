import { CONFIG } from './core/config.js';
import { createStore } from './core/store.js';
import { startLoop } from './core/loop.js';
import { Swarm } from './swarm/Swarm.js';
import { Renderer } from './render/Renderer.js';
import { SwarmView } from './render/SwarmView.js';
import { PointerInput } from './input/PointerInput.js';
import { MotionInput } from './input/MotionInput.js';
import { AudioInput } from './input/AudioInput.js';
import { createControls } from './ui/Controls.js';

const canvas = document.querySelector('#scene');
const store = createStore({ count: CONFIG.defaultBots, formation: 'organism', mode: 'assemble', breathe: false, wave: false, cameraState: 'off', cameraMessage: '', micState: 'off', micMessage: '' });

const swarm = new Swarm(CONFIG.maxBots);
swarm.setCount(store.get().count);
swarm.setFormation(store.get().formation);

const renderer = new Renderer(canvas);
const view = new SwarmView(renderer.scene, swarm);
const ui = createControls(document.querySelector('#panel'), store);
const pointer = new PointerInput(canvas);
const motion = new MotionInput((cameraState, cameraMessage) => store.set({ cameraState, cameraMessage }));
const audio = new AudioInput((micState, micMessage) => store.set({ micState, micMessage }));
// always release camera + microphone on unload
window.addEventListener('pagehide', () => { motion.stop(); audio.stop(); });
window.addEventListener('beforeunload', () => { motion.stop(); audio.stop(); });

// UI state -> simulation
store.subscribe((s, patch) => {
  if ('camera' in patch) { if (patch.camera === 'on') motion.start(); else motion.stop(); }
  if ('mic' in patch) { if (patch.mic === 'on') audio.start(); else audio.stop(); }
  if ('count' in patch) swarm.setCount(s.count);
  if ('formation' in patch) swarm.setFormation(s.formation);
  if ('mode' in patch) swarm.setMode(s.mode);
  if ('breathe' in patch) swarm.setBreathe(s.breathe);
  if ('wave' in patch) swarm.setWave(s.wave);
});

// Per-frame input handed to the simulation as plain numbers (swarm/ never sees DOM or Three.js).
const input = { pointer: { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: -1, strength: 0 }, motion: { intensity: 0 }, sound: audio.out };

let frames = 0, fpsStart = performance.now();
startLoop((dt, time) => {
  const want = pointer.inside && !renderer.rig.dragging ? 1 : 0;
  input.pointer.strength += (want - input.pointer.strength) * (1 - Math.exp(-dt * 10));
  renderer.update(dt); // camera first so the pointer ray matches this frame
  if (input.pointer.strength > 0.01) renderer.pointerRay(pointer.ndcX, pointer.ndcY, input.pointer);

  input.motion.intensity = motion.update(performance.now());
  if (motion.state === 'active') ui.setMotion(input.motion.intensity);

  audio.update(performance.now()); // fills input.sound (same object as audio.out); zeros when mic is off
  if (audio.state === 'active') ui.setSound(audio.out.level); // the meter shows the same value that drives the organism

  swarm.step(dt, time, input);
  view.update();
  renderer.render();

  frames++;
  const now = performance.now(); // real time, not the clamped sim dt
  if (now - fpsStart >= 500) {
    const fps = Math.round((frames * 1000) / (now - fpsStart));
    ui.setFps(fps);
    document.documentElement.dataset.fps = fps;
    frames = 0; fpsStart = now;
  }
});

window.__motix = { swarm, renderer, store, input, motion, audio }; // debugging/testing handle; contains no sensor data
document.documentElement.dataset.ready = 'true';
console.log('MOTIX phase 2 running:', swarm.count, 'bots');
