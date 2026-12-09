// Single requestAnimationFrame loop. dt is clamped so tab switches don't explode the sim.
export function startLoop(tick) {
  let last = performance.now();
  let time = 0;
  let running = true;
  function frame(now) {
    if (!running) return;
    const dt = Math.max(0, Math.min((now - last) / 1000, 1 / 20));
    last = now;
    time += dt;
    tick(dt, time);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return () => { running = false; };
}
