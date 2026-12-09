// Tuning presets per swarm mode. `stiffness` is eased toward its target so mode changes
// ramp up smoothly instead of snapping.
export const MODES = {
  assemble: { stiffness: 7, damping: 2.6, swirl: 0.2, noise: 1.1, sweep: 1.4 },
  scatter:  { stiffness: 0.9, damping: 1.4, swirl: 0.5, noise: 2.2, sweep: 0.12 },
};
