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
};
