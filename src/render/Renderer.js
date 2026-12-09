// Scene, camera, lights, orbit rig and resize handling. Knows nothing about swarm logic.
import * as THREE from './three.js';
import { CONFIG } from '../core/config.js';

export class Renderer {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x050912, 0.018);

    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);

    // Lights: cool key, warm rim, soft fill - gives the dark metallic bots some sparkle.
    this.scene.add(new THREE.HemisphereLight(0x8fb8ff, 0x10131c, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(10, 14, 12);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xff7a45, 1.4);
    rim.position.set(-12, -4, -10);
    this.scene.add(rim);
    this.glow = new THREE.PointLight(0x38e1ff, 120, 40);
    this.scene.add(this.glow);

    // Procedural studio environment so the metallic bots get crisp reflections (no external files).
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.BoxGeometry(40, 40, 40), new THREE.MeshBasicMaterial({ color: 0x0b1428, side: THREE.BackSide })));
    const panel = (w, h, color, x, y, z) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    panel(16, 8, new THREE.Color(7, 7, 8), 0, 17, 6);
    panel(8, 16, new THREE.Color(0.5, 4, 6), -18, 2, 4);
    panel(8, 14, new THREE.Color(6, 2.2, 0.8), 17, -2, -8);
    panel(24, 5, new THREE.Color(2, 2.4, 3.5), 0, -17, 4);
    this.scene.environment = pmrem.fromScene(env, 0.03).texture;
    this.scene.environmentIntensity = 0.9;
    pmrem.dispose();

    // Simple damped orbit rig (drag = rotate, wheel = zoom)
    this.rig = { yaw: 0.6, pitch: 0.25, dist: CONFIG.cameraDistance, vYaw: 0.04, vPitch: 0, vDist: 0, dragging: false, auto: true };
    this._bindPointer(canvas);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  _bindPointer(canvas) {
    const r = this.rig;
    let lx = 0, ly = 0;
    canvas.addEventListener('pointerdown', (e) => {
      r.dragging = true; r.auto = false; lx = e.clientX; ly = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!r.dragging) return;
      r.vYaw = -(e.clientX - lx) * 0.005; r.vPitch = (e.clientY - ly) * 0.005;
      lx = e.clientX; ly = e.clientY;
    });
    const up = () => { r.dragging = false; };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      r.vDist += Math.sign(e.deltaY) * 2.2;
    }, { passive: false });
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    const r = this.rig;
    if (!r.dragging) {
      const f = Math.pow(0.04, dt); // frame-rate independent damping
      r.vYaw = r.auto ? r.vYaw : r.vYaw * f;
      r.vPitch *= f;
    } else {
      r.vYaw *= 0.8; r.vPitch *= 0.8;
    }
    if (!r.auto && !r.dragging && Math.abs(r.vYaw) < 0.0005) { r.auto = true; r.vYaw = 0.04; }
    r.yaw += (r.auto ? r.vYaw * dt : r.vYaw);
    r.pitch = Math.max(-1.3, Math.min(1.3, r.pitch + r.vPitch));
    r.dist = Math.max(8, Math.min(70, r.dist + r.vDist * dt * 4));
    r.vDist *= Math.pow(0.02, dt);

    const cp = Math.cos(r.pitch);
    this.camera.position.set(Math.sin(r.yaw) * cp * r.dist, Math.sin(r.pitch) * r.dist, Math.cos(r.yaw) * cp * r.dist);
    this.camera.lookAt(0, 0, 0);
    this.glow.position.copy(this.camera.position).multiplyScalar(0.3);
  }

  // World-space ray through a normalized-device-coordinate point; written into plain numbers
  // so the simulation never needs to know about Three.js.
  pointerRay(ndcX, ndcY, out) {
    this._ray = this._ray || new THREE.Raycaster();
    this._v = this._v || new THREE.Vector2();
    this._ray.setFromCamera(this._v.set(ndcX, ndcY), this.camera);
    const { origin, direction } = this._ray.ray;
    out.ox = origin.x; out.oy = origin.y; out.oz = origin.z;
    out.dx = direction.x; out.dy = direction.y; out.dz = direction.z;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
