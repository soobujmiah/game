import * as THREE from "three";
import { Audio } from "./audio.js";
import { Input } from "./input.js";
import { Storage } from "./storage.js";
import { overlay, clearOverlay } from "./ui.js";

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
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow">Paused</div>
        <h2 class="panel-title">Take a breather</h2>
        <p class="panel-sub">${this.constructor.meta?.title ?? "Game"}</p>
        <div class="btn-col">
          <button class="btn btn-primary" data-action="resume">▶ Resume</button>
          <button class="btn btn-ghost" data-action="restart">↻ Restart</button>
          <button class="btn btn-ghost" data-action="exit">✕ Quit to Arcade</button>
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
