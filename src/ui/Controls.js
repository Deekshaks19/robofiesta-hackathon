// DOM control panel. Talks to the app only through the store.
import { CONFIG } from '../core/config.js';
import { FORMATION_NAMES } from '../swarm/formations/index.js';

export function createControls(root, store) {
  root.innerHTML = `
    <h1>MOTIX</h1>
    <p class="tag">Move. Interact. Experience.</p>
    <label class="row">
      <span>Bots <b id="count-out"></b></span>
      <input id="count" type="range" min="${CONFIG.minBots}" max="${CONFIG.maxBots}" step="250" />
    </label>
    <div class="row"><span>Swarm</span><div class="btns" id="modes"></div></div>
    <div class="row"><span>Formation</span><div class="btns" id="formations"></div></div>
    <div class="row"><span>Motion</span><div class="btns" id="effects"></div></div>
    <div class="row cam">
      <span>Camera <b id="cam-state"></b></span>
      <button id="cam-btn" type="button"></button>
      <div class="meter" role="meter" aria-label="Motion intensity" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0"><i id="cam-level"></i></div>
      <p class="cam-msg" id="cam-msg" aria-live="polite"></p>
    </div>
    <div class="row cam mic" id="mic-card">
      <span>Microphone <b id="mic-state"></b></span>
      <button id="mic-btn" type="button"></button>
      <div class="meter" id="mic-meter" role="meter" aria-label="Sound reactivity" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0"><i id="mic-level"></i></div>
      <p class="cam-msg" id="mic-msg" aria-live="polite"></p>
      <p class="cam-msg">Sound makes MOTIX react: quiet sound adds a gentle shiver, louder sound pulses the membranes, stirs the tendrils and makes it swell and glow, and a steady beat makes it pulse in time.</p>
      <p class="cam-msg priv">Privacy: sound is analysed live in your browser only. It is never recorded, saved or sent anywhere. The microphone starts only when you press the button.</p>
    </div>
    <p class="hint">Move your mouse over the swarm to disturb it. Drag to orbit, scroll to zoom.</p>
    <div class="stats"><span id="fps">-- fps</span></div>
  `;
  const slider = root.querySelector('#count');
  const out = root.querySelector('#count-out');

  const make = (parent, label, attr, onClick) => {
    const b = document.createElement('button');
    b.textContent = label; b.dataset[attr] = label.toLowerCase();
    b.addEventListener('click', onClick);
    root.querySelector(parent).appendChild(b);
    return b;
  };
  for (const m of ['Assemble', 'Scatter']) make('#modes', m, 'mode', () => store.set({ mode: m.toLowerCase() }));
  for (const f of FORMATION_NAMES) {
    const label = f[0].toUpperCase() + f.slice(1);
    make('#formations', label, 'name', () => store.set({ formation: f, mode: 'assemble' }));
  }
  make('#effects', 'Breathe', 'fx', () => store.set({ breathe: !store.get().breathe }));
  make('#effects', 'Wave', 'fx', () => store.set({ wave: !store.get().wave }));

  function sync(s) {
    slider.value = s.count;
    out.textContent = s.count.toLocaleString();
    for (const b of root.querySelectorAll('[data-mode]')) b.classList.toggle('active', b.dataset.mode === s.mode);
    for (const b of root.querySelectorAll('[data-name]')) b.classList.toggle('active', b.dataset.name === s.formation && s.mode === 'assemble');
    for (const b of root.querySelectorAll('[data-fx]')) b.classList.toggle('active', !!s[b.dataset.fx]);

    const on = s.cameraState === 'active' || s.cameraState === 'requesting';
    camBtn.textContent = on ? 'Camera OFF' : 'Camera ON';
    camBtn.classList.toggle('active', s.cameraState === 'active');
    camState.textContent = { off: 'OFF', requesting: 'REQUESTING PERMISSION', active: 'ACTIVE', error: 'ERROR' }[s.cameraState];
    camRoot.dataset.state = s.cameraState;
    camMsg.textContent = s.cameraMessage;
    if (s.cameraState !== 'active') setMotion(0);

    const micOn = s.micState === 'active' || s.micState === 'requesting';
    micBtn.textContent = micOn ? 'Microphone OFF' : 'Microphone ON';
    micBtn.classList.toggle('active', s.micState === 'active');
    micStateEl.textContent = { off: 'OFF', requesting: 'REQUESTING', active: 'ACTIVE', error: 'ERROR' }[s.micState];
    micCard.dataset.state = s.micState;
    micMsg.textContent = s.micMessage;
    if (s.micState !== 'active') setSound(0);
  }
  const camRoot = root.querySelector('.cam');
  const camBtn = root.querySelector('#cam-btn');
  const camState = root.querySelector('#cam-state');
  const camMsg = root.querySelector('#cam-msg');
  const meter = root.querySelector('.meter');
  const level = root.querySelector('#cam-level');
  camBtn.addEventListener('click', () => {
    const s = store.get().cameraState;
    store.set({ camera: s === 'active' || s === 'requesting' ? 'off' : 'on' });
  });
  let shown = -1;
  function setMotion(v) {
    const pct = Math.round(v * 100);
    if (pct === shown) return; // avoid touching the DOM when nothing changed
    shown = pct;
    level.style.width = pct + '%';
    meter.setAttribute('aria-valuenow', (pct / 100).toFixed(2));
  }
  const micCard = root.querySelector('#mic-card');
  const micBtn = root.querySelector('#mic-btn');
  const micStateEl = root.querySelector('#mic-state');
  const micMsg = root.querySelector('#mic-msg');
  const micMeter = root.querySelector('#mic-meter');
  const micLevel = root.querySelector('#mic-level');
  micBtn.addEventListener('click', () => {
    const s = store.get().micState;
    store.set({ mic: s === 'active' || s === 'requesting' ? 'off' : 'on' });
  });
  let soundShown = -1;
  function setSound(v) {
    const pct = Math.round(v * 100);
    if (pct === soundShown) return;
    soundShown = pct;
    micLevel.style.width = pct + '%';
    micMeter.setAttribute('aria-valuenow', (pct / 100).toFixed(2));
  }
  slider.addEventListener('input', () => store.set({ count: Number(slider.value) }));
  store.subscribe(sync);
  sync(store.get());

  const fps = root.querySelector('#fps');
  return { setFps: (v) => { fps.textContent = `${v} fps`; }, setMotion, setSound };
}
