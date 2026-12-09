// Webcam motion detection. Pure browser APIs; knows nothing about the swarm or the UI.
//
// Privacy: frames are drawn to a tiny offscreen canvas, reduced to a grayscale byte array, and compared
// with the previous sample. Nothing is stored beyond that one low-res grayscale buffer, which is dropped
// on stop(). No frame is encoded, uploaded, recorded or displayed.
//
// No loop of its own: the app calls update(now) from its single rAF loop; sampling is throttled inside.
import { CONFIG } from '../core/config.js';

const M = CONFIG.motion;

export class MotionInput {
  // onState(state, message): state is 'off' | 'requesting' | 'active' | 'error'
  constructor(onState) {
    this.onState = onState || (() => {});
    this.state = 'off';
    this.intensity = 0; // smoothed, normalized 0..1
    this._stream = null;
    this._video = null;
    this._canvas = null;
    this._ctx = null;
    this._prev = null;
    this._cur = null;
    this._lastSample = 0;
    this._token = 0; // invalidates in-flight start() calls when stop() is called meanwhile
    document.addEventListener('visibilitychange', () => { this._hasPrev = false; });
    this._onEnded = () => { if (this.state === 'active') this._fail('Camera disconnected.'); };
  }

  _setState(state, message = '') {
    this.state = state;
    this.onState(state, message);
  }

  async start() {
    if (this.state === 'active' || this.state === 'requesting') return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this._setState('error', window.isSecureContext
        ? 'Camera API not supported in this browser.'
        : 'Camera needs a secure context (use localhost or HTTPS).');
      return;
    }
    const token = ++this._token;
    this._setState('requesting', 'Waiting for camera permission...');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
        audio: false,
      });
    } catch (err) {
      if (token !== this._token) return; // user switched off while the prompt was open
      this._setState('error', describeError(err));
      return;
    }
    if (token !== this._token) { stopStream(stream); return; } // cancelled while pending: release immediately

    try {
      this._stream = stream;
      const video = this._video = document.createElement('video');
      video.muted = true; video.playsInline = true;
      video.srcObject = stream;
      for (const t of stream.getVideoTracks()) t.addEventListener('ended', this._onEnded);
      await video.play();
      if (token !== this._token) return; // stop() already cleaned everything up
      this._canvas = document.createElement('canvas');
      this._canvas.width = M.sampleW; this._canvas.height = M.sampleH;
      this._ctx = this._canvas.getContext('2d', { willReadFrequently: true });
      this._prev = new Uint8Array(M.sampleW * M.sampleH);
      this._cur = new Uint8Array(M.sampleW * M.sampleH);
      this._hasPrev = false;
      this._lastSample = 0;
      this.intensity = 0;
      this._setState('active', 'Camera active - wave to disturb the swarm.');
    } catch (err) {
      if (token !== this._token) return;
      this._fail(describeError(err));
    }
  }

  _fail(message) {
    this._release();
    this.intensity = 0;
    this._setState('error', message);
  }

  stop() {
    this._token++; // cancel any pending start()
    const wasOff = this.state === 'off';
    this._release();
    this.intensity = 0;
    if (!wasOff) this._setState('off', '');
  }

  _release() {
    if (this._stream) stopStream(this._stream, this._onEnded);
    if (this._video) { this._video.pause(); this._video.srcObject = null; }
    this._stream = this._video = this._canvas = this._ctx = this._prev = this._cur = null;
    this._hasPrev = false;
  }

  // Call once per frame from the main loop. Cheap no-op unless a sample is due.
  update(now) {
    if (this.state !== 'active' || !this._video) return this.intensity;
    const gap = now - this._lastSample;
    if (gap < M.sampleIntervalMs) return this.intensity;
    if (this._video.readyState < 2) return this.intensity;
    this._lastSample = now;

    const { sampleW: w, sampleH: h } = M;
    this._ctx.drawImage(this._video, 0, 0, w, h);
    const rgba = this._ctx.getImageData(0, 0, w, h).data;
    const cur = this._cur, prev = this._prev, n = w * h;
    for (let i = 0, j = 0; i < n; i++, j += 4) cur[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;

    let raw = 0;
    // A stale previous sample (tab was hidden / page stalled) would read as a huge fake motion spike.
    if (this._hasPrev && gap < M.staleGapMs) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const d = Math.abs(cur[i] - prev[i]) - M.noiseFloor;
        if (d > 0) sum += d;
      }
      raw = Math.min(1, (sum / ((255 - M.noiseFloor) * n)) * M.gain);
    }
    this._cur = prev; this._prev = cur; this._hasPrev = true;

    // Fast attack, slower release so the value is stable but responsive.
    const dt = Math.min(gap, 200) / 1000;
    const rate = raw > this.intensity ? M.attack : M.release;
    this.intensity += (raw - this.intensity) * (1 - Math.exp(-dt * rate));
    return this.intensity;
  }
}

function stopStream(stream, onEnded) {
  for (const t of stream.getTracks()) {
    if (onEnded) t.removeEventListener('ended', onEnded);
    t.stop();
  }
}

function describeError(err) {
  switch (err && err.name) {
    case 'NotAllowedError': case 'SecurityError': return 'Permission denied. Allow camera access in the browser and retry.';
    case 'NotFoundError': case 'OverconstrainedError': case 'DevicesNotFoundError': return 'No camera found.';
    case 'NotReadableError': case 'AbortError': return 'Camera is busy or unavailable (used by another app?).';
    default: return 'Could not start camera' + (err && err.message ? `: ${err.message}` : '.');
  }
}
