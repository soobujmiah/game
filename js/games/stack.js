import * as THREE from "three";
import { GameBase } from "../core/gamebase.js";
import { rand, clamp, damp, NEON } from "../core/utils.js";

const START_SIZE = 3.2;
const BLOCK_H = 0.62;

export default class StackTower extends GameBase {
  static meta = {
    id: "stack",
    title: "Stack Tower",
    tagline: "Time your drops and build the tallest neon tower.",
    icon: "🗼",
    color: "#8b5cf6",
    genre: "Puzzle",
    difficulty: "Easy",
    controls: "Space / Click / Tap to drop · drag/QE rotates view",
    orbitDrag: true,
  };

  constructor(ctx) {
    super(ctx);
    this.scene.background = new THREE.Color(0x060512);
    this.scene.fog = new THREE.Fog(0x060512, 26, 80);
    this.addLights({ ambient: 0.5, dir: 1.3, dirPos: [8, 20, 10] });

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(6, 6.6, 1.2, 40),
      new THREE.MeshStandardMaterial({ color: 0x141129, roughness: 0.6, metalness: 0.5 })
    );
    base.position.y = -0.6;
    base.receiveShadow = true;
    this.scene.add(base);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(6.2, 0.06, 8, 60),
      new THREE.MeshStandardMaterial({ color: 0x8b5cf6, emissive: 0x8b5cf6, emissiveIntensity: 1.2 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.02;
    this.scene.add(ring);

    this.blockGroup = new THREE.Group();
    this.scene.add(this.blockGroup);
    this.falling = [];

    this.camera.position.set(10, 8, 10);
    this.camera.lookAt(0, 2, 0);
    this.reset();
    this.playing = false;
  }

  reset() {
    for (const c of [...this.blockGroup.children]) this.blockGroup.remove(c);
    for (const f of this.falling) this.scene.remove(f.mesh);
    this.falling = [];
    this.layer = 0;
    this.score = 0;
    this.combo = 0;
    this.time = 0;
    this.speed = 2.4;
    this.towerTop = 0;

    const first = this._makeBlock(START_SIZE, START_SIZE, 0, 0, 0, 0);
    this.blockGroup.add(first);
    this.prev = { x: 0, z: 0, sx: START_SIZE, sz: START_SIZE };
    this._spawnMoving();
    this.hud({ showLives: false, showLevel: false, showTime: false });
  }

  _makeBlock(w, d, x, z, y, colorIdx) {
    const color = NEON[colorIdx % NEON.length];
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.4, roughness: 0.35, metalness: 0.35 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, BLOCK_H, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(m.geometry),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })
    );
    m.add(edges);
    return m;
  }

  _spawnMoving() {
    const axis = this.layer % 2 === 0 ? "x" : "z";
    const p = this.prev;
    const mesh = this._makeBlock(p.sx, p.sz, p.x, p.z, this.towerTop + BLOCK_H / 2, this.layer);
    this.blockGroup.add(mesh);
    this.moving = {
      mesh,
      axis,
      sx: p.sx,
      sz: p.sz,
      offset: 0,
      dir: Math.random() < 0.5 ? 1 : -1,
      speed: this.speed,
      colorIdx: this.layer,
    };
    this.moving.offset = -this.moving.dir * (p.sx + 1.6);
  }

  start() {
    super.start();
    const best = this.storage.getScore("stack");
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">${this.constructor.meta.genre}</div>
        <h2 class="panel-title">${this.constructor.meta.icon} ${this.constructor.meta.title}</h2>
        <p class="panel-sub">${this.constructor.meta.tagline}</p>
        <div class="controls-grid">
          <div><kbd>Space</kbd><span>Drop block</span></div>
          <div><kbd>Click</kbd><span>Drop block</span></div>
        </div>
        ${best ? `<div class="best-badge">Best: ${best.toLocaleString()}</div>` : ""}
        <div class="btn-col">
          <button class="btn btn-primary" data-action="play">▶ Play</button>
          <button class="btn btn-ghost" data-action="exit">← Arcade</button>
        </div>
      </div>`);
    this.bindOverlay({ play: () => this.begin(), exit: () => this.exit() });
  }

  begin() {
    this.hideOverlay();
    this.input.clearQueues();
    this.reset();
    this.playing = true;
    this.audio.go();
  }

  _drop() {
    const m = this.moving;
    const p = this.prev;
    const size = m.axis === "x" ? m.sx : m.sz;
    const prevCenter = m.axis === "x" ? p.x : p.z;
    const curCenter = prevCenter + m.offset;
    const prevStart = prevCenter - size / 2;
    const prevEnd = prevCenter + size / 2;
    const curStart = curCenter - size / 2;
    const curEnd = curCenter + size / 2;
    const overlapStart = Math.max(prevStart, curStart);
    const overlapEnd = Math.min(prevEnd, curEnd);
    const overlap = overlapEnd - overlapStart;

    if (overlap <= 0.02) {
      this.falling.push({ mesh: m.mesh, axis: m.axis, vel: m.dir * 4, vy: 2 });
      this.audio.hit();
      this.playing = false;
      this.end();
      return;
    }

    const perfect = Math.abs(m.offset) < 0.07;
    const newCenter = (overlapStart + overlapEnd) / 2;
    const newSize = perfect ? size : overlap;
    const delta = m.offset;

    m.mesh.position.y = this.towerTop + BLOCK_H / 2;
    if (m.axis === "x") {
      m.mesh.position.x = newCenter;
      m.mesh.position.z = p.z;
      m.mesh.scale.x = newSize / m.sx;
    } else {
      m.mesh.position.z = newCenter;
      m.mesh.position.x = p.x;
      m.mesh.scale.z = newSize / m.sz;
    }

    if (!perfect) {
      const cutSize = size - newSize;
      const cutCenter = delta > 0 ? overlapEnd + cutSize / 2 : overlapStart - cutSize / 2;
      const cut = this._makeBlock(
        m.axis === "x" ? cutSize : m.sx,
        m.axis === "x" ? m.sz : cutSize,
        m.axis === "x" ? cutCenter : p.x,
        m.axis === "x" ? p.z : cutCenter,
        this.towerTop + BLOCK_H / 2,
        m.colorIdx
      );
      this.scene.add(cut);
      this.falling.push({ mesh: cut, axis: m.axis, vel: (delta > 0 ? 1 : -1) * 3, vy: 1.5 });
    }

    this.combo = perfect ? this.combo + 1 : 0;
    this.score += 10 + (perfect ? 5 + this.combo : 0);
    if (perfect) this.audio.powerup();
    else this.audio.bounce();
    this.burst(m.mesh.position, NEON[m.colorIdx % NEON.length], perfect ? 18 : 6, perfect ? 6 : 3.5, 0.55);

    this.layer += 1;
    this.towerTop += BLOCK_H;
    this.speed = Math.min(6.5, 2.4 + this.layer * 0.09);

    this.prev = {
      x: m.axis === "x" ? newCenter : p.x,
      z: m.axis === "x" ? p.z : newCenter,
      sx: m.axis === "x" ? newSize : p.sx,
      sz: m.axis === "x" ? p.sz : newSize,
    };
    this.hud({ score: this.score });
    this._spawnMoving();
  }

  update(dt, t) {
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.vy -= 22 * dt;
      f.mesh.position.y += f.vy * dt;
      if (f.axis === "x") f.mesh.position.x += f.vel * dt;
      else f.mesh.position.z += f.vel * dt;
      f.mesh.rotation.x += dt * 2;
      f.mesh.rotation.z += dt * 1.4;
      if (f.mesh.position.y < -24) {
        this.scene.remove(f.mesh);
        this.falling.splice(i, 1);
      }
    }

    if (!this.playing) {
      this.orbitCamera(dt, new THREE.Vector3(10, 8, 10), new THREE.Vector3(0, 1.5, 0));
      return;
    }
    if (this.paused || this.over) return;

    this.time += dt;
    this.hud({ time: this.time });

    const tap = this.input.tap();
    if (this.input.pressed("action") || this.input.pressed("jump") || tap || this.input.pressed("down")) {
      this._drop();
      if (!this.playing) return;
    }

    const m = this.moving;
    const size = m.axis === "x" ? m.sx : m.sz;
    const range = size + 1.6;
    m.offset += m.dir * m.speed * dt;
    if (m.offset > range) {
      m.offset = range;
      m.dir = -1;
    } else if (m.offset < -range) {
      m.offset = -range;
      m.dir = 1;
    }
    const center = (m.axis === "x" ? this.prev.x : this.prev.z) + m.offset;
    if (m.axis === "x") m.mesh.position.x = center;
    else m.mesh.position.z = center;

    const targetY = this.towerTop + 6;
    if (!this._camBase) this._camBase = new THREE.Vector3(10, 8, 10);
    this._camBase.y = damp(this._camBase.y, targetY, 3, dt);
    this._camBase.x = damp(this._camBase.x, 10, 3, dt);
    this._camBase.z = damp(this._camBase.z, 10, 3, dt);
    this.orbitCamera(dt, this._camBase, new THREE.Vector3(0, this.towerTop + 1.5, 0));
  }
}
