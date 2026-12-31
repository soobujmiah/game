import * as THREE from "three";
import { Input } from "./input.js";

// Owns the WebGL renderer and the requestAnimationFrame loop. Games supply a
// scene, a camera and an update callback; the engine handles resize, timing
// and input frame bookkeeping.
export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0x05060f, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = null;
    this.camera = null;
    this.updateFn = null;
    this.running = false;
    this.paused = false;
    this.elapsed = 0;
    this._last = 0;
    this._raf = null;
    this.quality = "high";
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
    this.resize();
  }

  setQuality(q) {
    this.quality = q;
    const dpr = q === "low" ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.pixelRatio = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = q !== "low";
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  setScene(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.resize();
  }

  start(updateFn) {
    this.updateFn = updateFn;
    if (this.running) return;
    this.running = true;
    this._last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      this._raf = requestAnimationFrame(loop);
      let dt = (now - this._last) / 1000;
      this._last = now;
      if (dt > 0.05) dt = 0.05; // clamp huge frames (tab switch)
      this.elapsed += dt;
      if (!this.paused && this.updateFn) this.updateFn(dt, this.elapsed);
      if (this.scene && this.camera) this.renderer.render(this.scene, this.camera);
      Input.endFrame();
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  setPaused(p) {
    this.paused = p;
    if (!p) this._last = performance.now();
  }

  dispose() {
    this.stop();
    window.removeEventListener("resize", this._onResize);
    this.renderer.dispose();
  }
}
