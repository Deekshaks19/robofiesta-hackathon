// Mouse hover tracking -> normalized device coords. Pure DOM; knows nothing about the swarm.
// Only hover with a mouse counts (touch/drag are used for camera orbit).
export class PointerInput {
  constructor(el) {
    this.ndcX = 0; this.ndcY = 0;
    this.inside = false;
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') { this.inside = false; return; }
      const r = el.getBoundingClientRect();
      this.ndcX = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.ndcY = -(((e.clientY - r.top) / r.height) * 2 - 1);
      this.inside = true;
    });
    el.addEventListener('pointerleave', () => { this.inside = false; });
  }
}
