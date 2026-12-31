import * as THREE from "three";
import { GameBase } from "../core/gamebase.js";
import { rand, randInt, clamp, lerp, damp, makeGridTexture, makeGlowTexture } from "../core/utils.js";

const N = 16; // board is N x N cells
const CELL = 1.15;

export default class CubeSnake extends GameBase {
  static meta = {
    id: "snake",
    title: "Cube Snake",
    tagline: "The classic grid snake, rebuilt in neon 3D.",
    icon: "🐍",
    color: "#34d399",
    genre: "Arcade",
    difficulty: "Medium",
    controls: "Arrow keys / WASD · swipe · drag/QE to rotate view",
    orbitDrag: true,
  };

  constructor(ctx) {
    super(ctx);
    this.scene.background = new THREE.Color(0x04070d);
    this.scene.fog = new THREE.Fog(0x04070d, 30, 70);
    this.addLights({ ambient: 0.55, dir: 1.3, dirPos: [8, 18, 10] });

    // Board
    this.board = new THREE.Group();
    const tex = makeGridTexture({ cells: N, size: 512, line: "rgba(52,211,153,0.35)", bg: "rgba(4,10,14,1)" });
    tex.repeat.set(1, 1);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(N * CELL, N * CELL),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0.3, emissive: 0x062018, emissiveIntensity: 0.6 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.board.add(floor);

    // Glowing border
    const borderMat = new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x34d399, emissiveIntensity: 1.1, roughness: 0.3 });
    const half = (N * CELL) / 2;
    for (const [x, z, w, d] of [
      [0, -half, N * CELL + 0.4, 0.3],
      [0, half, N * CELL + 0.4, 0.3],
      [-half, 0, 0.3, N * CELL + 0.4],
      [half, 0, 0.3, N * CELL + 0.4],
    ]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, d), borderMat);
      b.position.set(x, 0.25, z);
      this.board.add(b);
    }
    this.scene.add(this.board);

    // Snake materials
    this.headMat = new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x34d399, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.4 });
    this.bodyMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.45, roughness: 0.4 });
    this.geo = new THREE.BoxGeometry(CELL * 0.86, CELL * 0.86, CELL * 0.86);

    // Food
    this.foodMat = new THREE.MeshStandardMaterial({ color: 0xff2d78, emissive: 0xff2d78, emissiveIntensity: 1.2, roughness: 0.2 });
    this.foodGeo = new THREE.OctahedronGeometry(CELL * 0.42);
    this.food = new THREE.Mesh(this.foodGeo, this.foodMat);
    this.foodGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(64, "rgba(255,45,120,0.8)", "rgba(255,45,120,0)"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.foodGlow.scale.set(3, 3, 1);
    this.food.add(this.foodGlow);
    this.scene.add(this.food);

    // Segment pool
    this.segPool = [];
    this.segGroup = new THREE.Group();
    this.scene.add(this.segGroup);

    this.reset();
    this.playing = false;
    this._homePos = new THREE.Vector3(0, 17, 12);
    this._homeTarget = new THREE.Vector3(0, 0, 0);
    this.camera.position.copy(this._homePos);
    this.camera.lookAt(0, 0, 0);
  }

  _toWorld(gx, gy) {
    return new THREE.Vector3((gx - N / 2 + 0.5) * CELL, CELL * 0.5, (gy - N / 2 + 0.5) * CELL);
  }

  reset() {
    this.snake = [
      { x: 7, y: 8 },
      { x: 6, y: 8 },
      { x: 5, y: 8 },
    ];
    this.prev = this.snake.map((s) => ({ ...s }));
    this.dir = { x: 1, y: 0 };
    this.pendingDir = null;
    this.moveT = 0;
    this.interval = 0.2;
    this.score = 0;
    this.foodCount = 0;
    this.time = 0;
    this.grow = 0;
    this._placeFood();
    this.hud({ showLives: false, showLevel: false, showTime: true });
  }

  _placeFood() {
    const occupied = new Set(this.snake.map((s) => `${s.x},${s.y}`));
    let x, y, tries = 0;
    do {
      x = randInt(0, N - 1);
      y = randInt(0, N - 1);
      tries++;
    } while (occupied.has(`${x},${y}`) && tries < 400);
    this.foodCell = { x, y };
    this.food.position.copy(this._toWorld(x, y));
  }

  start() {
    super.start();
    const best = this.storage.getScore("snake");
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">${this.constructor.meta.genre}</div>
        <h2 class="panel-title">${this.constructor.meta.icon} ${this.constructor.meta.title}</h2>
        <p class="panel-sub">${this.constructor.meta.tagline}</p>
        <div class="controls-grid">
          <div><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd><span>Steer</span></div>
          <div><kbd>WASD</kbd><span>Also works</span></div>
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

  _step() {
    if (this.pendingDir) {
      if (!(this.pendingDir.x === -this.dir.x && this.pendingDir.y === -this.dir.y)) this.dir = this.pendingDir;
      this.pendingDir = null;
    }
    this.prev = this.snake.map((s) => ({ ...s }));
    const head = { x: this.snake[0].x + this.dir.x, y: this.snake[0].y + this.dir.y };

    // Wall collision
    if (head.x < 0 || head.x >= N || head.y < 0 || head.y >= N) {
      this.audio.hit();
      this.playing = false;
      this.end();
      return;
    }
    // Self collision (tail moves away unless growing)
    const body = this.grow > 0 ? this.snake : this.snake.slice(0, -1);
    if (body.some((s) => s.x === head.x && s.y === head.y)) {
      this.audio.hit();
      this.playing = false;
      this.end();
      return;
    }

    this.snake.unshift(head);
    let ate = false;
    if (head.x === this.foodCell.x && head.y === this.foodCell.y) {
      ate = true;
      this.foodCount += 1;
      this.score += 10 + Math.floor(this.foodCount / 5) * 5;
      this.grow += 1;
      this.interval = Math.max(0.075, 0.2 - this.foodCount * 0.004);
      this.audio.coin();
      this.burst(this.food.position, 0xff2d78, 12, 5.5, 0.55);
      this._placeFood();
    }
    if (this.grow > 0) this.grow -= 1;
    else this.snake.pop();

    if (ate) this.hud({ score: this.score });
  }

  update(dt, t) {
    this.orbitCamera(dt, this._homePos, this._homeTarget);
    // Food pulse always
    this.food.rotation.y += dt * 2.2;
    this.food.position.y = CELL * 0.5 + Math.sin(t * 3) * 0.08;
    const pulse = 1 + Math.sin(t * 5) * 0.08;
    this.food.scale.set(pulse, pulse, pulse);

    if (!this.playing) {
      this._renderSnake(t, 1);
      return;
    }
    if (this.paused || this.over) return;

    this.time += dt;
    this.hud({ time: this.time });

    // Input queue
    if (this.input.pressed("left")) this.pendingDir = { x: -1, y: 0 };
    else if (this.input.pressed("right")) this.pendingDir = { x: 1, y: 0 };
    else if (this.input.pressed("up")) this.pendingDir = { x: 0, y: -1 };
    else if (this.input.pressed("down")) this.pendingDir = { x: 0, y: 1 };
    const sw = this.input.swipe();
    if (sw === "left") this.pendingDir = { x: -1, y: 0 };
    else if (sw === "right") this.pendingDir = { x: 1, y: 0 };
    else if (sw === "up") this.pendingDir = { x: 0, y: -1 };
    else if (sw === "down") this.pendingDir = { x: 0, y: 1 };

    this.moveT += dt;
    while (this.moveT >= this.interval) {
      this.moveT -= this.interval;
      this._step();
      if (!this.playing) break;
    }
    this._renderSnake(t, clamp(this.moveT / this.interval, 0, 1));
  }

  _renderSnake(t, k) {
    // ensure pool size
    while (this.segPool.length < this.snake.length) {
      const m = new THREE.Mesh(this.geo, this.bodyMat);
      m.castShadow = true;
      // The first pooled segment is always the head — give it eyes + tongue.
      if (this.segPool.length === 0 && !this.tongue) {
        const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, emissive: 0x666666, emissiveIntensity: 0.4 });
        const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0a0a12 });
        for (const sx of [-1, 1]) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), eyeMat);
          eye.position.set(sx * 0.21, 0.18, 0.42);
          const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), pupilMat);
          pupil.position.set(sx * 0.21, 0.2, 0.54);
          m.add(eye, pupil);
        }
        const tongueMat = new THREE.MeshStandardMaterial({ color: 0xff2d78, emissive: 0xff2d78, emissiveIntensity: 0.7, roughness: 0.4 });
        this.tongue = new THREE.Group();
        this.tongue.position.set(0, -0.08, 0.48);
        for (const sa of [-1, 1]) {
          const fork = new THREE.Group();
          fork.rotation.y = sa * 0.38;
          const tip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.34), tongueMat);
          tip.position.z = 0.17;
          fork.add(tip);
          this.tongue.add(fork);
        }
        m.add(this.tongue);
      }
      this.segGroup.add(m);
      this.segPool.push(m);
    }
    for (let i = 0; i < this.segPool.length; i++) {
      const m = this.segPool[i];
      if (i >= this.snake.length) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      const cur = this.snake[i];
      const prv = this.prev[i] || cur;
      const a = this._toWorld(prv.x, prv.y);
      const b = this._toWorld(cur.x, cur.y);
      m.position.lerpVectors(a, b, k);
      m.position.y += Math.sin(t * 6 - i * 0.7) * 0.035;
      m.material = i === 0 ? this.headMat : this.bodyMat;
      // Taper from head to tail for a more organic snake silhouette.
      const f = this.snake.length > 1 ? i / (this.snake.length - 1) : 0;
      const s = i === 0 ? 1.1 : Math.max(0.5, 0.96 - f * 0.44);
      m.scale.set(s, s, s);
      if (i === 0) {
        // face travel direction
        const angle = Math.atan2(this.dir.x, this.dir.y);
        m.rotation.y = angle;
        if (this.tongue) {
          const flick = Math.sin(t * 7) > 0.25 ? 1 : 0.12;
          this.tongue.scale.set(1, 1, flick);
        }
      }
    }
  }
}
