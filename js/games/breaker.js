import * as THREE from "three";
import { GameBase } from "../core/gamebase.js";
import { rand, randInt, clamp, lerp, damp, choice, makeGridTexture, NEON } from "../core/utils.js";

const FIELD_W = 17;
const FIELD_D = 17;
const COLS = 10;
const ROWS = 6;

export default class BlockBreaker extends GameBase {
  static meta = {
    id: "breaker",
    title: "Block Breaker",
    tagline: "Smash every neon brick with the energy ball.",
    icon: "🧱",
    color: "#ff8a3d",
    genre: "Arcade",
    difficulty: "Medium",
    controls: "← → move paddle · Space launch · drag/QE rotates view",
    orbitDrag: true,
  };

  constructor(ctx) {
    super(ctx);
    this.scene.background = new THREE.Color(0x08060f);
    this.scene.fog = new THREE.Fog(0x08060f, 30, 80);
    this.addLights({ ambient: 0.55, dir: 1.25, dirPos: [6, 18, 8] });

    // Floor
    const tex = makeGridTexture({ cells: 24, size: 512, line: "rgba(255,138,61,0.22)", bg: "rgba(10,8,18,1)" });
    tex.repeat.set(8, 8);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.3, emissive: 0x180c06, emissiveIntensity: 0.5 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Walls
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 0.5, roughness: 0.4 });
    this.wallLeft = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.6, FIELD_D + 2), wallMat);
    this.wallLeft.position.set(-FIELD_W / 2 - 0.2, 0.8, -FIELD_D / 2);
    this.wallRight = this.wallLeft.clone();
    this.wallRight.position.x = FIELD_W / 2 + 0.2;
    const back = new THREE.Mesh(new THREE.BoxGeometry(FIELD_W + 1, 1.6, 0.4), wallMat);
    back.position.set(0, 0.8, -FIELD_D - 0.2);
    this.scene.add(this.wallLeft, this.wallRight, back);

    // Paddle — grouped model: glowing core, bright top strip, pink end
    // guards and a cyan under-light. Group scale.x still drives wide mode.
    this.paddleMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 0.7, roughness: 0.25, metalness: 0.5 });
    this.paddle = new THREE.Group();
    const paddleCore = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.4, 0.7), this.paddleMat);
    paddleCore.castShadow = true;
    const topStrip = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.12, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xbdf6ff, emissiveIntensity: 1.2, roughness: 0.2 })
    );
    topStrip.position.set(0, 0.24, -0.2);
    const guardMat = new THREE.MeshStandardMaterial({ color: 0xff2d78, emissive: 0xff2d78, emissiveIntensity: 0.8, roughness: 0.3, metalness: 0.4 });
    for (const sx of [-1, 1]) {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.58, 0.88), guardMat);
      guard.position.set(sx * 1.28, 0.05, 0);
      guard.castShadow = true;
      this.paddle.add(guard);
    }
    const paddleLight = new THREE.PointLight(0x22d3ee, 5, 6);
    paddleLight.position.set(0, 0.9, 0.3);
    this.paddle.add(paddleCore, topStrip, paddleLight);
    this.paddle.position.set(0, 0.2, 0.5);
    this.scene.add(this.paddle);
    this.paddleBaseW = 2.4;

    // Ball
    this.ballMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd166, emissiveIntensity: 1.4, roughness: 0.15 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 14), this.ballMat);
    this.ball.castShadow = true;
    this.scene.add(this.ball);
    this.ballLight = new THREE.PointLight(0xffd166, 12, 12);
    this.scene.add(this.ballLight);

    this.brickGroup = new THREE.Group();
    this.scene.add(this.brickGroup);
    this.powerups = [];

    this.camera.position.set(0, 11, 9.5);
    this.camera.lookAt(0, 0, -7);
    this.reset();
    this.playing = false;
  }

  reset() {
    this.score = 0;
    this.lives = 3;
    this.level = 1;
    this.time = 0;
    this.paddleX = 0;
    this.balls = [];
    this.powerups = [];
    this.launched = false;
    this.launchT = 0;
    this.sticky = true;
    this.hud({ showLives: true, showLevel: true, showTime: false });
    this._clearBricks();
    this._buildLevel();
    this._spawnBall(true);
  }

  _clearBricks() {
    for (const c of [...this.brickGroup.children]) this.brickGroup.remove(c);
    this.bricks = [];
  }

  _buildLevel() {
    const layout = this.level % 3;
    const bw = (FIELD_W - 1.2) / COLS;
    const bh = 0.62;
    const bd = 0.9;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        let on = true;
        if (layout === 1) on = !(r === 2 && (c === 0 || c === COLS - 1));
        else if (layout === 2) on = (r + c) % 2 === 0 || r < 2;
        else on = r < ROWS - (this.level > 3 ? 1 : 0);
        if (!on) continue;
        const color = NEON[(r + this.level) % NEON.length];
        const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.35 });
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.9, bh, bd), mat);
        const x = -FIELD_W / 2 + 0.6 + bw * (c + 0.5);
        const z = -FIELD_D + 0.8 + r * (bd + 0.12);
        m.position.set(x, bh / 2, z);
        m.castShadow = true;
        this.brickGroup.add(m);
        this.bricks.push({ mesh: m, x, z, w: bw * 0.9, d: bd, h: bh, hp: r < 1 && this.level > 2 ? 2 : 1, row: r });
      }
    }
  }

  _spawnBall(sticky = false) {
    this.ball.position.set(this.paddleX, 0.32, -0.2);
    this.ball.visible = true;
    this.balls = [{ mesh: this.ball, x: this.paddleX, z: -0.2, vx: 0, vz: 0, stuck: sticky, speed: 8 + this.level * 0.7 }];
    this.sticky = sticky;
    this.launched = !sticky;
  }

  _launch() {
    if (!this.launched) {
      const b = this.balls[0];
      const angle = rand(-0.35, 0.35);
      b.vx = Math.sin(angle) * b.speed;
      b.vz = -Math.cos(angle) * b.speed;
      b.stuck = false;
      this.launched = true;
      this.audio.go();
    }
  }

  start() {
    super.start();
    const best = this.storage.getScore("breaker");
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">${this.constructor.meta.genre}</div>
        <h2 class="panel-title">${this.constructor.meta.icon} ${this.constructor.meta.title}</h2>
        <p class="panel-sub">${this.constructor.meta.tagline}</p>
        <div class="controls-grid">
          <div><kbd>←</kbd><kbd>→</kbd><span>Move paddle</span></div>
          <div><kbd>Space</kbd><span>Launch ball</span></div>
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
  }

  _dropPowerup(x, z) {
    if (Math.random() > 0.16) return;
    const kinds = ["wide", "multi", "slow", "life"];
    const kind = choice(kinds);
    const colors = { wide: 0x22d3ee, multi: 0xffd166, slow: 0x8b5cf6, life: 0x34d399 };
    const m = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.4, 0),
      new THREE.MeshStandardMaterial({ color: colors[kind], emissive: colors[kind], emissiveIntensity: 1.1, roughness: 0.2 })
    );
    m.position.set(x, 0.5, z);
    this.scene.add(m);
    this.powerups.push({ mesh: m, kind, z });
  }

  _loseBall() {
    this.lives -= 1;
    this.audio.hit();
    this.hud({ lives: this.lives });
    if (this.lives <= 0) {
      this.playing = false;
      this.end();
    } else {
      this._spawnBall(true);
    }
  }

  _nextLevel() {
    this.level += 1;
    this.audio.win();
    this.score += 100;
    this._clearBricks();
    this._buildLevel();
    this._spawnBall(true);
    this.hud({ level: this.level, score: this.score });
  }

  update(dt, t) {
    if (!this.playing) {
      this.ball.rotation.y += dt;
      this.orbitCamera(dt, new THREE.Vector3(0, 11, 9.5), new THREE.Vector3(0, 0, -7));
      return;
    }
    if (this.paused || this.over) return;

    this.time += dt;
    this.hud({ time: this.time });

    // Paddle movement
    const sens = 16 * this.ctx.settings.sensitivity;
    let ax = 0;
    if (this.input.isDown("left")) ax -= 1;
    if (this.input.isDown("right")) ax += 1;
    this.paddleX = clamp(this.paddleX + ax * sens * dt, -FIELD_W / 2 + this.paddle.scale.x / 2, FIELD_W / 2 - this.paddle.scale.x / 2);
    // touch: drag toward tap x is complex; use swipe
    const sw = this.input.swipe();
    if (sw === "left") this.paddleX -= 2.2;
    if (sw === "right") this.paddleX += 2.2;
    const dv = this.input.dragVector(true);
    if (dv) this.paddleX += dv.x * 26 * dt;
    this.paddleX = clamp(this.paddleX, -FIELD_W / 2 + this.paddle.scale.x / 2, FIELD_W / 2 - this.paddle.scale.x / 2);
    this.paddle.position.x = this.paddleX;

    const tap = this.input.tap();
    if (this.input.pressed("action") || this.input.pressed("jump") || tap) this._launch();

    // Paddle glow pulse
    this.paddleMat.emissiveIntensity = 0.6 + Math.sin(t * 4) * 0.2;

    // Balls
    for (let bi = this.balls.length - 1; bi >= 0; bi--) {
      const b = this.balls[bi];
      if (b.stuck) {
        b.x = this.paddleX;
        b.z = -0.2;
        b.mesh.position.set(b.x, 0.32, b.z);
        continue;
      }
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.mesh.position.set(b.x, 0.32, b.z);
      b.mesh.rotation.x += dt * 6;
      b.mesh.rotation.z += dt * 4;
      // Sparkle trail behind the energy ball.
      this.burst(b.mesh.position, 0xffd166, 1, 0.7, 0.3);

      // Walls
      if (b.x < -FIELD_W / 2 + 0.32) {
        b.x = -FIELD_W / 2 + 0.32;
        b.vx = Math.abs(b.vx);
        this.audio.bounce();
      } else if (b.x > FIELD_W / 2 - 0.32) {
        b.x = FIELD_W / 2 - 0.32;
        b.vx = -Math.abs(b.vx);
        this.audio.bounce();
      }
      if (b.z < -FIELD_D + 0.32) {
        b.z = -FIELD_D + 0.32;
        b.vz = Math.abs(b.vz);
        this.audio.bounce();
      }

      // Paddle
      if (b.vz > 0 && b.z > -0.1 && b.z < 0.9 && Math.abs(b.x - this.paddleX) < this.paddle.scale.x / 2 + 0.32) {
        const rel = clamp((b.x - this.paddleX) / (this.paddle.scale.x / 2 + 0.32), -1, 1);
        const speed = Math.hypot(b.vx, b.vz);
        const angle = rel * 1.05;
        b.vx = Math.sin(angle) * speed;
        b.vz = -Math.cos(angle) * speed;
        b.z = -0.1;
        this.audio.bounce();
        this.paddleMat.emissiveIntensity = 1.4;
      }

      // Bricks
      for (let i = this.bricks.length - 1; i >= 0; i--) {
        const br = this.bricks[i];
        if (Math.abs(b.x - br.x) < br.w / 2 + 0.32 && Math.abs(b.z - br.z) < br.d / 2 + 0.32) {
          // determine bounce axis by penetration
          const penX = br.w / 2 + 0.32 - Math.abs(b.x - br.x);
          const penZ = br.d / 2 + 0.32 - Math.abs(b.z - br.z);
          if (penX < penZ) b.vx = -b.vx;
          else b.vz = -b.vz;
          br.hp -= 1;
          if (br.hp <= 0) {
            this.brickGroup.remove(br.mesh);
            this.bricks.splice(i, 1);
            this.score += 10 + br.row * 2;
            this.audio.coin();
            this.burst(br.mesh.position, NEON[(br.row + this.level) % NEON.length], 10, 5, 0.5);
            this._dropPowerup(br.x, br.z);
            this.hud({ score: this.score });
          } else {
            this.audio.hit();
            br.mesh.material.emissiveIntensity = 1.2;
          }
          break;
        }
      }

      // Lost
      if (b.z > 3) {
        this.balls.splice(bi, 1);
      }
    }

    if (this.playing && this.balls.length === 0) this._loseBall();
    if (this.playing && this.bricks.length === 0) this._nextLevel();

    // Powerups
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const p = this.powerups[i];
      p.z += 6 * dt;
      p.mesh.position.z = p.z;
      p.mesh.rotation.y += dt * 4;
      if (p.z > 1.5) {
        this.scene.remove(p.mesh);
        this.powerups.splice(i, 1);
        continue;
      }
      if (Math.abs(p.z - 0.5) < 0.8 && Math.abs(p.mesh.position.x - this.paddleX) < this.paddle.scale.x / 2 + 0.5) {
        this.audio.powerup();
        if (p.kind === "wide") {
          this.paddle.scale.x = 1.7;
          this.paddleBaseW = 2.4 * 1.7;
          this.later(() => {
            this.paddle.scale.x = 1;
            this.paddleBaseW = 2.4;
          }, 9000);
        } else if (p.kind === "slow") {
          this.balls.forEach((b) => {
            b.vx *= 0.7;
            b.vz *= 0.7;
          });
        } else if (p.kind === "multi") {
          const src = this.balls[0];
          if (src && !src.stuck) {
            for (let k = 0; k < 2; k++) {
              const nb = { mesh: this.ball.clone(), x: src.x, z: src.z, vx: src.vx * (k ? 1 : -1) + rand(-2, 2), vz: src.vz, stuck: false, speed: src.speed };
              nb.mesh.material = this.ballMat;
              this.scene.add(nb.mesh);
              this.balls.push(nb);
            }
          }
        } else if (p.kind === "life") {
          this.lives = Math.min(5, this.lives + 1);
          this.hud({ lives: this.lives });
        }
        this.score += 15;
        this.scene.remove(p.mesh);
        this.powerups.splice(i, 1);
      }
    }

    // Ball light follows first ball
    if (this.balls[0]) {
      this.ballLight.position.set(this.balls[0].x, 1.2, this.balls[0].z);
    }

    // Camera
    if (!this._camBase) this._camBase = new THREE.Vector3(0, 11, 9.5);
    this._camBase.x = damp(this._camBase.x, this.paddleX * 0.3, 4, dt);
    this.orbitCamera(dt, this._camBase, new THREE.Vector3(this.paddleX * 0.4, 0, -7));
  }
}
