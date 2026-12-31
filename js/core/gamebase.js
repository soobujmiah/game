import * as THREE from "three";
import { Audio } from "./audio.js";
import { Input } from "./input.js";
import { Storage } from "./storage.js";
import { overlay, clearOverlay } from "./ui.js";
import { clamp, rand } from "./utils.js";

// Shared base class for every mini-game. Handles scene/camera setup, disposal
// of GPU resources, HUD wiring and the pause/overlay plumbing.
export class GameBase {
  constructor(ctx) {
    this.ctx = ctx;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 600);
    this.audio = Audio;
    this.input = Input;
    this.storage = Storage;

    this.score = 0;
    this.level = 1;
    this.lives = 3;
    this.time = 0;
    this.coins = 0;
    this.running = false;
    this.paused = false;
    this.over = false;
    this.started = false;

    this._disposables = new Set();
    this._timers = [];

    // ---- camera orbit (perspective rotate) ---------------------------
    this.orbitYaw = 0;
    this.orbitPitch = 0;
    this.orbitHold = 0; // -1/0/+1 from HUD hold buttons
    this.autoRotate = false;
    this._orbitDrag = null;
    this._orbitHandlers = [];
    this._attachOrbitDrag();

    // ---- shared particle bursts (polish) -----------------------------
    this._particles = [];
    this._particleGeo = new THREE.BoxGeometry(0.17, 0.17, 0.17);
  }

  // ---- camera orbit ---------------------------------------------------
  // Drag with the right mouse button anywhere, with the left button in
  // games whose meta sets `orbitDrag: true`, or hold Q/E (yaw) and R/F
  // (pitch). HUD buttons and the auto-rotate toggle feed the same state.
  _attachOrbitDrag() {
    const overlayVisible = () => document.getElementById("game-overlay")?.classList.contains("visible");
    const onDown = (e) => {
      if (!this.running || this.over || overlayVisible()) return;
      if (e.target?.closest?.("button")) return;
      const leftOK = e.button === 0 && (this.constructor.meta?.orbitDrag || e.altKey);
      if (leftOK || e.button === 2) {
        this._orbitDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      }
    };
    const onMove = (e) => {
      const d = this._orbitDrag;
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      d.x = e.clientX;
      d.y = e.clientY;
      if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
      if (d.moved) {
        this.orbitYaw += dx * 0.006;
        this.orbitPitch = clamp(this.orbitPitch + dy * 0.004, -0.7, 0.7);
        this.input.clearQueues(); // a camera drag is not a tap/swipe
      }
    };
    const onUp = (e) => {
      if (this._orbitDrag && e.pointerId === this._orbitDrag.id) this._orbitDrag = null;
    };
    const onCtx = (e) => {
      if (this.running && !this.over) e.preventDefault();
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("contextmenu", onCtx);
    this._orbitHandlers = [
      ["pointerdown", onDown],
      ["pointermove", onMove],
      ["pointerup", onUp],
      ["pointercancel", onUp],
      ["contextmenu", onCtx],
    ];
  }

  _orbitTick(dt) {
    if (this.input.isDown("orbitLeft")) this.orbitYaw += dt * 1.9;
    if (this.input.isDown("orbitRight")) this.orbitYaw -= dt * 1.9;
    if (this.input.isDown("orbitPitchUp")) this.orbitPitch = clamp(this.orbitPitch - dt * 1.2, -0.7, 0.7);
    if (this.input.isDown("orbitPitchDown")) this.orbitPitch = clamp(this.orbitPitch + dt * 1.2, -0.7, 0.7);
    if (this.orbitHold) this.orbitYaw += this.orbitHold * dt * 1.9;
    if (this.autoRotate) this.orbitYaw += dt * 0.5;
  }

  // Position the camera at `basePos` (the game's home view), rotated by the
  // player's orbit yaw/pitch around `target`, then look at the target.
  orbitCamera(dt, basePos, target) {
    this._orbitTick(dt);
    const offset = new THREE.Vector3().subVectors(basePos, target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    sph.theta += this.orbitYaw;
    sph.phi = clamp(sph.phi + this.orbitPitch, 0.22, 1.48);
    const pos = new THREE.Vector3().setFromSpherical(sph).add(target);
    this.camera.position.copy(pos);
    this.camera.lookAt(target);
  }

  // ---- particles ------------------------------------------------------
  burst(pos, color = 0xffd166, n = 14, speed = 7, life = 0.7) {
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(
        this._particleGeo,
        new THREE.MeshBasicMaterial({ color, transparent: true })
      );
      mesh.position.copy(pos);
      mesh.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
      const vel = new THREE.Vector3(rand(-1, 1), rand(-0.4, 1.1), rand(-1, 1));
      if (vel.lengthSq() < 0.001) vel.set(0, 1, 0);
      vel.normalize().multiplyScalar(rand(speed * 0.35, speed));
      this.scene.add(mesh);
      this._particles.push({ mesh, vel, life, maxLife: life, spin: rand(3, 9) });
    }
    while (this._particles.length > 260) {
      const old = this._particles.shift();
      this.scene.remove(old.mesh);
      old.mesh.material.dispose();
    }
  }

  _updateParticles(dt) {
    for (let i = this._particles.length - 1; i >= 0; i--) {
      const p = this._particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this._particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 6.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.y += p.spin * 0.7 * dt;
      p.mesh.material.opacity = clamp(p.life / p.maxLife, 0, 1);
    }
  }

  // Runs after update() every frame (wired by the host). Override-friendly:
  // games that define their own postUpdate should call super.postUpdate().
  postUpdate(dt, t) {
    if (this.paused) return;
    this._updateParticles(dt);
  }

  // ---- resource helpers ---------------------------------------------
  track(...objects) {
    for (const o of objects) this._disposables.add(o);
    return objects[0];
  }

  geom(geo) {
    this._disposables.add(geo);
    return geo;
  }

  mat(mat) {
    this._disposables.add(mat);
    return mat;
  }

  mesh(geo, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(this.geom(geo), this.mat(mat));
    m.position.set(x, y, z);
    return m;
  }

  later(fn, delay) {
    const id = setTimeout(() => {
      this._timers = this._timers.filter((t) => t !== id);
      if (!this.over) fn();
    }, delay);
    this._timers.push(id);
    return id;
  }

  // ---- lighting -----------------------------------------------------
  addLights({ ambient = 0.5, dir = 1.2, dirColor = 0xffffff, dirPos = [6, 12, 8] } = {}) {
    const amb = new THREE.AmbientLight(0xffffff, ambient);
    const d = new THREE.DirectionalLight(dirColor, dir);
    d.position.set(...dirPos);
    if (this.ctx.settings.quality !== "low") {
      d.castShadow = true;
      d.shadow.mapSize.set(1024, 1024);
      d.shadow.camera.near = 1;
      d.shadow.camera.far = 80;
      d.shadow.camera.left = -30;
      d.shadow.camera.right = 30;
      d.shadow.camera.top = 30;
      d.shadow.camera.bottom = -30;
      d.shadow.bias = -0.0012;
    }
    this.scene.add(amb, d);
    return { amb, d };
  }

  // ---- HUD / overlay ------------------------------------------------
  hud(opts = {}) {
    this.ctx.setHud({
      score: this.score,
      level: this.level,
      lives: this.lives,
      time: this.time,
      ...opts,
    });
  }

  bindOverlay(handlers) {
    const root = document.getElementById("game-overlay");
    root.querySelectorAll("[data-action]").forEach((btn) => {
      btn.onclick = () => {
        this.audio.click();
        const fn = handlers[btn.dataset.action];
        if (fn) fn();
      };
    });
  }

  showOverlay(html) {
    overlay(html);
  }

  hideOverlay() {
    clearOverlay();
  }

  // ---- lifecycle (override) ----------------------------------------
  start() {
    this.running = true;
    this.started = true;
  }

  update(dt, t) {}

  pause() {
    if (this.over || this.paused) return;
    this.paused = true;
    this.ctx.engine.setPaused(true);
    this.audio.click();
    const bn = Storage.settings.lang === "bn";
    const P = bn
      ? { eyebrow: "বিরতি", title: "একটু জিরিয়ে নাও", resume: "▶ আবার শুরু", restart: "↻ আবার শুরু থেকে", quit: "✕ আর্কেডে ফিরে যাও" }
      : { eyebrow: "Paused", title: "Take a breather", resume: "▶ Resume", restart: "↻ Restart", quit: "✕ Quit to Arcade" };
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow">${P.eyebrow}</div>
        <h2 class="panel-title">${P.title}</h2>
        <p class="panel-sub">${this.constructor.meta?.title ?? "Game"}</p>
        <div class="btn-col">
          <button class="btn btn-primary" data-action="resume">${P.resume}</button>
          <button class="btn btn-ghost" data-action="restart">${P.restart}</button>
          <button class="btn btn-ghost" data-action="exit">${P.quit}</button>
        </div>
      </div>`);
    this.bindOverlay({
      resume: () => this.resumeGame(),
      restart: () => this.ctx.onRestart(),
      exit: () => this.ctx.onExit(),
    });
  }

  resumeGame() {
    this.paused = false;
    this.ctx.engine.setPaused(false);
    this.hideOverlay();
  }

  resume() {
    this.paused = false;
  }

  // Called by the host when the game ends; override for custom flow.
  end() {
    this.over = true;
    this.running = false;
    this.ctx.onGameOver(this.score, { coins: this.coins, level: this.level, time: this.time });
  }

  exit() {
    this.ctx.onExit();
  }

  destroy() {
    this._timers.forEach((id) => clearTimeout(id));
    this._timers = [];
    for (const [type, fn] of this._orbitHandlers) window.removeEventListener(type, fn);
    this._orbitHandlers = [];
    this._particles = [];
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          for (const k in m) {
            const v = m[k];
            if (v && v.isTexture) v.dispose();
          }
          m.dispose();
        });
      }
    });
    this.scene.clear();
    this._disposables.forEach((d) => d.dispose && d.dispose());
    this._disposables.clear();
  }
}

// Common helpers for building a floor / grid quickly.
export function makeGridFloor({ size = 20, divisions = 20, color = 0x22d3ee, opacity = 0.25, y = 0 } = {}) {
  const grid = new THREE.GridHelper(size, divisions, color, color);
  grid.position.y = y;
  grid.material.transparent = true;
  grid.material.opacity = opacity;
  return grid;
}

export function makePlane({ size = 60, color = 0x0b0f24, y = 0 } = {}) {
  const g = new THREE.PlaneGeometry(size, size);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.2 });
  const p = new THREE.Mesh(g, m);
  p.rotation.x = -Math.PI / 2;
  p.position.y = y;
  p.receiveShadow = true;
  return p;
}
