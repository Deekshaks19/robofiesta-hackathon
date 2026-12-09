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
  // Microphone analysis (see input/AudioInput.js)
  audio: {
    fftSize: 512,
    silenceDb: -62,            // below this RMS level everything reads as silence
    floorMinDb: -75, floorMaxDb: -40, floorRiseDbPerSec: 0.4, // adaptive room-noise floor
    marginDb: 6, rangeDb: 45,  // level = 0 at floor+margin, 1 at floor+margin+range
    attack: 18, release: 4,    // smoothing rates (1/s)
    onsetMin: 0.14, onsetRatio: 1.35, onsetMargin: 0.07, onsetGapMs: 170, avgRate: 3,
    rhythmCv: 0.3,             // max interval variation (stddev/mean) to count as rhythmic
  },
};
