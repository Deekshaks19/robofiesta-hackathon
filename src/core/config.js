// Central tuning constants. No imports; safe to use from any module.
export const CONFIG = {
  maxBots: 20000,
  minBots: 500,
  defaultBots: 6000,
  botSize: 0.17,
  // Formation dimensions are defined for this reference count and scale with sqrt/cbrt of it
  // so spacing between bots stays roughly constant.
  sphereRefCount: 6000,
  sphereRefRadius: 8,
  cameraDistance: 30,
  pointerRadius: 5,
  pointerStrength: 90,
  maxSpeed: 24,
  // Webcam motion detection (see input/MotionInput.js)
  motion: {
    sampleW: 32, sampleH: 24,  // frames are reduced to this size before comparison
    sampleIntervalMs: 66,      // ~15 samples/second
    staleGapMs: 2500,          // comparisons across a longer gap are discarded
    noiseFloor: 14,            // per-pixel gray-level change ignored as sensor noise (0..255)
    gain: 16,                 // scales mean change to 0..1; raise for less sensitive rooms
    attack: 14, release: 3.5,  // smoothing rates (1/s) when motion rises / falls
  },
};
