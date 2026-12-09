// Microphone sound analysis. Pure browser APIs; knows nothing about the swarm or the UI.
//
// Privacy: the microphone stream feeds ONLY an AnalyserNode. It is never connected to the speakers or any
// recorder/worklet, and no sample is stored, saved, uploaded or transmitted. Each frame we read the analyser,
// reduce it to a handful of numbers (level, bass/mid/treble, onset) and discard the raw data. stop() stops the
// tracks, disconnects the nodes and closes the AudioContext.
//
// No loop of its own: the app calls update(now) from its single rAF loop.
import { CONFIG } from '../core/config.js';

const A = CONFIG.audio;

export class AudioInput {
  // onState(state, message): state is 'off' | 'requesting' | 'active' | 'error'
  constructor(onState) {
    this.onState = onState || (() => {});
    this.state = 'off';
    // Analysis result, reused every frame (no allocation). onset > 0 only in the frame a beat is detected.
    this.out = { level: 0, bass: 0, mid: 0, treble: 0, onset: 0, rhythm: 0 };
    this._token = 0; // invalidates in-flight start() calls when stop() is called meanwhile
    this._stream = null; this._ctx = null; this._source = null; this._analyser = null;
    this._time = null; this._freq = null;
    this._onEnded = () => { if (this.state === 'active') this._fail('Microphone disconnected.'); };
    this._reset();
  }

  _reset() {
    const o = this.out;
    o.level = o.bass = o.mid = o.treble = o.onset = o.rhythm = 0;
    this._floorDb = -70; this._avg = 0; this._lastOnset = -1e9; this._onsets = []; this._last = 0;
  }

  _setState(state, message = '') { this.state = state; this.onState(state, message); }

  async start() {
    if (this.state === 'active' || this.state === 'requesting') return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !Ctx) {
      this._setState('error', window.isSecureContext
        ? 'Microphone / Web Audio not supported in this browser.'
        : 'Microphone needs a secure context (use localhost or HTTPS).');
      return;
    }
    const token = ++this._token;
    this._setState('requesting', 'Waiting for microphone permission...');
    let stream;
    try {
      // Raw-ish signal: processing like AGC/noise suppression would flatten exactly the dynamics we want.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false,
      });
    } catch (err) {
      if (token !== this._token) return; // switched off while the prompt was open
      this._setState('error', describeError(err));
      return;
    }
    if (token !== this._token) { stopStream(stream); return; } // cancelled while pending: release immediately

    try {
      this._stream = stream;
      for (const t of stream.getAudioTracks()) t.addEventListener('ended', this._onEnded);
      const ctx = this._ctx = new Ctx();
      this._source = ctx.createMediaStreamSource(stream);
      const an = this._analyser = ctx.createAnalyser();
      an.fftSize = A.fftSize; an.smoothingTimeConstant = 0.6;
      this._source.connect(an); // deliberately NOT connected to ctx.destination: no playback, no feedback
      this._time = new Float32Array(an.fftSize);
      this._freq = new Uint8Array(an.frequencyBinCount);
      this._reset();
      // Not awaited: a context that is slow to resume must not leave the UI stuck on REQUESTING.
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      this._setState('active', 'Microphone active - make some noise.');
    } catch (err) {
      if (token !== this._token) return;
      this._fail(describeError(err));
    }
  }

  _fail(message) {
    this._release();
    this._reset();
    this._setState('error', message);
  }

  stop() {
    this._token++; // cancel any pending start()
    const wasOff = this.state === 'off';
    this._release();
    this._reset();
    if (!wasOff) this._setState('off', '');
  }

  _release() {
    if (this._stream) stopStream(this._stream, this._onEnded);
    try { if (this._source) this._source.disconnect(); } catch { /* already disconnected */ }
    try { if (this._analyser) this._analyser.disconnect(); } catch { /* already disconnected */ }
    if (this._ctx && this._ctx.state !== 'closed') this._ctx.close().catch(() => {});
    this._stream = this._ctx = this._source = this._analyser = this._time = this._freq = null;
  }

  // Call once per frame from the main loop. Returns the shared `out` object.
  update(now) {
    const o = this.out;
    o.onset = 0;
    if (this.state !== 'active' || !this._analyser) return o;
    const dt = this._last ? Math.min((now - this._last) / 1000, 0.1) : 0.016;
    this._last = now;

    // loudness: RMS of the waveform in dB, measured against a slowly adapting room-noise floor
    const an = this._analyser, td = this._time, fd = this._freq;
    an.getFloatTimeDomainData(td);
    let sum = 0;
    for (let i = 0; i < td.length; i++) sum += td[i] * td[i];
    const db = 20 * Math.log10(Math.sqrt(sum / td.length) + 1e-8);
    if (db < this._floorDb) this._floorDb = db;                       // floor drops immediately...
    else this._floorDb = Math.min(A.floorMaxDb, this._floorDb + A.floorRiseDbPerSec * dt); // ...and creeps up slowly
    this._floorDb = Math.max(this._floorDb, A.floorMinDb);
    const raw = db < A.silenceDb ? 0 : clamp01((db - (this._floorDb + A.marginDb)) / A.rangeDb);
    o.level += (raw - o.level) * (1 - Math.exp(-dt * (raw > o.level ? A.attack : A.release)));
    if (o.level < 0.004) o.level = 0;

    // frequency bands (analyser bins are sampleRate / fftSize wide)
    an.getByteFrequencyData(fd);
    const hz = this._ctx.sampleRate / an.fftSize;
    const gate = Math.min(1, o.level * 3); // bands are silent when the overall level is
    const k = 1 - Math.exp(-dt * 12);
    o.bass += (band(fd, hz, 20, 250) * gate - o.bass) * k;
    o.mid += (band(fd, hz, 250, 2000) * gate - o.mid) * k;
    o.treble += (band(fd, hz, 2000, 8000) * gate - o.treble) * k;

    // onsets: a jump of the level well above its own recent average = a beat/clap/hit
    const avg = this._avg;
    if (raw > A.onsetMin && raw > avg * A.onsetRatio + A.onsetMargin && now - this._lastOnset > A.onsetGapMs) {
      o.onset = clamp01(0.45 + (raw - avg) * 1.4);
      this._lastOnset = now;
      this._onsets.push(now);
      if (this._onsets.length > 6) this._onsets.shift();
    }
    this._avg += (raw - avg) * (1 - Math.exp(-dt * A.avgRate));

    // rhythm: >=3 recent onsets at nearly even intervals (a steady beat)
    const t = this._onsets;
    let target = 0;
    if (t.length >= 4 && now - t[t.length - 1] < 1800) {
      let mean = 0; const n = t.length - 1;
      for (let i = 1; i < t.length; i++) mean += t[i] - t[i - 1];
      mean /= n;
      let v = 0;
      for (let i = 1; i < t.length; i++) { const d = t[i] - t[i - 1] - mean; v += d * d; }
      if (mean < 1500 && Math.sqrt(v / n) / mean < A.rhythmCv) target = 1;
    }
    o.rhythm += (target - o.rhythm) * (1 - Math.exp(-dt * (target > o.rhythm ? 3 : 1.2)));
    return o;
  }
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

function band(fd, hz, lo, hi) {
  const a = Math.max(1, Math.floor(lo / hz)), b = Math.min(fd.length - 1, Math.ceil(hi / hz));
  let s = 0;
  for (let i = a; i <= b; i++) s += fd[i];
  return s / ((b - a + 1) * 255);
}

function stopStream(stream, onEnded) {
  for (const t of stream.getTracks()) {
    if (onEnded) t.removeEventListener('ended', onEnded);
    t.stop();
  }
}

function describeError(err) {
  switch (err && err.name) {
    case 'NotAllowedError': case 'SecurityError': return 'Permission denied. Allow microphone access in the browser and retry.';
    case 'NotFoundError': case 'OverconstrainedError': case 'DevicesNotFoundError': return 'No microphone found.';
    case 'NotReadableError': case 'AbortError': return 'Microphone is busy or unavailable (used by another app?).';
    default: return 'Could not start microphone' + (err && err.message ? `: ${err.message}` : '.');
  }
}
