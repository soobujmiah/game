import * as THREE from "three";
import { GameBase } from "../core/gamebase.js";
import { rand, randInt, clamp, lerp, damp, makeGlowTexture, makeGridTexture } from "../core/utils.js";

const GAP = 3.4;
const PIPE_SPACING = 9;
const SPAWN_Z = -62;

export default class FlappyCube extends GameBase {
  static meta = {
    id: "flappy",
    title: "Flappy Cube",
    tagline: "Tap to flap through a canyon of neon pipes.",
    icon: "🐤",
    color: "#ffd166",
    genre: "Arcade",
    difficulty: "Medium",
    controls: "Space / Click / Tap to flap",
  };

  constructor(ctx) {
    super(ctx);
    this.scene.background = new THREE.Color(0x070a1a);
    this.scene.fog = new THREE.Fog(0x070a1a, 26, 78);
    this.addLights({ ambient: 0.55, dir: 1.25, dirPos: [6, 16, 8] });

    // Ground
    const tex = makeGridTexture({ cells: 30, size: 512, line: "rgba(255,209,102,0.28)", bg: "rgba(10,10,24,1)" });
    tex.repeat.set(10, 30);
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 240),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0.3, emissive: 0x1a1408, emissiveIntensity: 0.5 })
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.set(0, -6, -70);
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    // Clouds
    const cloudTex = makeGlowTexture(128, "rgba(255,255,255,0.5)", "rgba(255,255,255,0)");
    this.clouds = [];
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, opacity: rand(0.15, 0.4) }));
      const sc = rand(8, 20);
      s.scale.set(sc, sc * 0.5, 1);
      s.position.set(rand(-30, 30), rand(-4, 12), rand(-90, 10));
      this.scene.add(s);
      this.clouds.push({ s, speed: rand(0.4, 1.2) });
    }

    // Bird
    this.bird = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.7, 0.7),
      new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffd166, emissiveIntensity: 0.7, roughness: 0.25, metalness: 0.4 })
    );
    body.castShadow = true;
    const wingGeo = new THREE.BoxGeometry(1.1, 0.14, 0.5);
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xff8a3d, emissive: 0xff8a3d, emissiveIntensity: 0.6 });
    this.wingL = new THREE.Mesh(wingGeo, wingMat);
    this.wingL.position.set(-0.6, 0, 0);
    this.wingR = new THREE.Mesh(wingGeo, wingMat);
    this.wingR.position.set(0.6, 0, 0);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(64, "rgba(255,209,102,0.8)", "rgba(255,209,102,0)"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(2.6, 2.6, 1);
    this.bird.add(body, this.wingL, this.wingR, glow);
    this.scene.add(this.bird);

    this.matPipe = new THREE.MeshStandardMaterial({ color: 0x8b5cf6, emissive: 0x8b5cf6, emissiveIntensity: 0.45, roughness: 0.35, metalness: 0.4 });
    this.matPipeRim = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 1.0, roughness: 0.3 });
    this.geoPipe = new THREE.BoxGeometry(26, 1, 1.2);
    this.geoRim = new THREE.BoxGeometry(26.4, 0.28, 1.5);

    this.pipes = [];
    this.reset();
    this.playing = false;
    this.camera.position.set(0, 2.4, 7);
    this.camera.lookAt(0, 1.6, -8);
  }

  reset() {
    for (const p of this.pipes) this.scene.remove(p.group);
    this.pipes = [];
    this.birdY = 1.4;
    this.vy = 0;
    this.score = 0;
    this.lives = 3;
    this.time = 0;
    this.speed = 7;
    this.spawnT = 1.2;
    this.inv = 0;
    this.bird.position.set(0, this.birdY, 0);
    this.bird.rotation.set(0, 0, 0);
    this.hud({ showLevel: false, showLives: true, showTime: false });
  }

  start() {
    super.start();
    const best = this.storage.getScore("flappy");
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">${this.constructor.meta.genre}</div>
        <h2 class="panel-title">${this.constructor.meta.icon} ${this.constructor.meta.title}</h2>
        <p class="panel-sub">${this.constructor.meta.tagline}</p>
        <div class="controls-grid">
          <div><kbd>Space</kbd><span>Flap</span></div>
          <div><kbd>Click</kbd><span>Flap</span></div>
          <div><kbd>Tap</kbd><span>Flap</span></div>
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

  _spawnPipe() {
    const gapY = rand(-2.2, 3.4);
    const group = new THREE.Group();
    const bottomH = gapY - GAP / 2 - (-6);
    const topH = 20 - (gapY + GAP / 2);
    const bottom = new THREE.Mesh(this.geoPipe, this.matPipe);
    bottom.scale.y = Math.max(0.5, bottomH);
    bottom.position.y = -6 + bottomH / 2;
    bottom.castShadow = true;
    const top = new THREE.Mesh(this.geoPipe, this.matPipe);
    top.scale.y = Math.max(0.5, topH);
    top.position.y = gapY + GAP / 2 + topH / 2;
    top.castShadow = true;
    const rimB = new THREE.Mesh(this.geoRim, this.matPipeRim);
    rimB.position.y = gapY - GAP / 2;
    const rimT = new THREE.Mesh(this.geoRim, this.matPipeRim);
    rimT.position.y = gapY + GAP / 2;
    group.add(bottom, top, rimB, rimT);
    group.position.z = SPAWN_Z;
    this.scene.add(group);
    this.pipes.push({ group, gapY, z: SPAWN_Z, scored: false });
  }

  _hit() {
    if (this.inv > 0) return;
    this.lives -= 1;
    this.inv = 1.4;
    this.audio.hit();
    this.hud({ lives: this.lives });
    if (this.lives <= 0) {
      this.audio.explode();
      this.playing = false;
      this.end();
    }
  }

  update(dt, t) {
    // clouds drift
    for (const c of this.clouds) {
      c.s.position.z += dt * c.speed;
      if (c.s.position.z > 12) c.s.position.z = -95;
    }

    if (!this.playing) {
      this.bird.position.y = 1.4 + Math.sin(t * 2.4) * 0.25;
      this.bird.rotation.z = Math.sin(t * 2.4 + 1) * 0.15;
      return;
    }
    if (this.paused || this.over) return;

    this.time += dt;
    this.speed = Math.min(16, 7 + this.score * 0.12);
    this.hud({ score: this.score, lives: this.lives });

    // Flap
    const tap = this.input.tap();
    if (this.input.pressed("jump") || this.input.pressed("action") || tap || this.input.swipe() === "up") {
      this.vy = 7.4;
      this.audio.jump();
    }

    // Physics
    this.vy -= 20 * dt;
    this.birdY += this.vy * dt;
    if (this.birdY < -5.4) {
      this.birdY = -5.4;
      this.vy = 0;
      this._hit();
    }
    if (this.birdY > 9) {
      this.birdY = 9;
      this.vy = Math.min(this.vy, 0);
    }
    this.bird.position.y = this.birdY;
    this.bird.rotation.z = clamp(this.vy * 0.05, -0.5, 0.6);
    const flap = this.vy > 2 ? 0.9 : 0.25;
    this.wingL.rotation.z = damp(this.wingL.rotation.z, flap, 14, dt);
    this.wingR.rotation.z = damp(this.wingR.rotation.z, -flap, 14, dt);

    if (this.inv > 0) {
      this.inv -= dt;
      this.bird.visible = Math.floor(t * 14) % 2 === 0;
    } else {
      this.bird.visible = true;
    }

    // Spawn
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this._spawnPipe();
      this.spawnT = PIPE_SPACING / this.speed;
    }

    // Move pipes
    const dz = this.speed * dt;
    for (let i = this.pipes.length - 1; i >= 0; i--) {
      const p = this.pipes[i];
      p.z += dz;
      p.group.position.z = p.z;
      if (p.z > 12) {
        this.scene.remove(p.group);
        this.pipes.splice(i, 1);
        continue;
      }
      if (!p.scored && p.z > 0.6) {
        p.scored = true;
        this.score += 1;
        this.audio.coin();
        this.burst(this.bird.position, 0xffd166, 8, 4, 0.4);
        this.hud({ score: this.score });
      }
      if (this.inv <= 0 && Math.abs(p.z) < 0.75) {
        const r = 0.42;
        if (this.birdY - r < p.gapY - GAP / 2 || this.birdY + r > p.gapY + GAP / 2) {
          this._hit();
        }
      }
    }

    // Camera follows slightly
    this.camera.position.y = 2.4 + this.birdY * 0.22;
    this.camera.lookAt(0, this.birdY * 0.4 + 1.2, -8);
  }
}
