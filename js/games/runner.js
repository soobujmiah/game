import * as THREE from "three";
import { GameBase } from "../core/gamebase.js";
import { rand, randInt, clamp, lerp, damp, choice, makeGridTexture, makeGlowTexture } from "../core/utils.js";

const LANES = [-2.4, 0, 2.4];

export default class NeonRunner extends GameBase {
  static meta = {
    id: "runner",
    title: "Neon Runner",
    tagline: "Sprint the synthwave highway — jump, slide, dodge.",
    icon: "🏃",
    color: "#22d3ee",
    genre: "Arcade",
    difficulty: "Easy",
    controls: "← → steer · ↑ / Space jump · ↓ slide",
  };

  constructor(ctx) {
    super(ctx);
    this.scene.background = new THREE.Color(0x05060f);
    this.scene.fog = new THREE.Fog(0x05060f, 22, 90);
    this.addLights({ ambient: 0.5, dir: 1.2, dirPos: [6, 14, 6] });

    // Scrolling neon floor
    this.gridTex = makeGridTexture({ cells: 20, size: 512, line: "rgba(34,211,238,0.45)", bg: "rgba(6,9,24,1)" });
    this.gridTex.repeat.set(6, 26);
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 220),
      new THREE.MeshStandardMaterial({ map: this.gridTex, roughness: 0.75, metalness: 0.35, emissive: 0x0a1838, emissiveIntensity: 0.5 })
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.z = -60;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    // Side rails
    const railMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 1.2, roughness: 0.3 });
    this.rails = [];
    for (const x of [-9.5, 9.5]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 220), railMat);
      rail.position.set(x, 0.12, -60);
      this.scene.add(rail);
      this.rails.push(rail);
    }

    // Distant city silhouette
    this._buildCity();

    // Player — articulated 3D runner (head, torso, swinging arms/legs)
    const glowTex = makeGlowTexture(64, "rgba(34,211,238,0.9)", "rgba(34,211,238,0)");
    this.player = new THREE.Group();
    const rig = new THREE.Group();
    this.playerBody = rig;
    const suitMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.45 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x16203d, roughness: 0.5, metalness: 0.3 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf2c9a0, roughness: 0.6 });
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xff2d78, emissive: 0xff2d78, emissiveIntensity: 0.85, roughness: 0.3 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.36), suitMat);
    torso.position.y = 1.08;
    torso.castShadow = true;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 0.18), darkMat);
    pack.position.set(0, 1.12, 0.27);
    pack.castShadow = true;
    const packLight = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.04), pinkMat);
    packLight.position.set(0, 1.24, 0.37);
    const head = new THREE.Group();
    head.position.y = 1.62;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 16), skinMat);
    skull.castShadow = true;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.13, 0.08), pinkMat);
    visor.position.set(0, 0.03, -0.23);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.285, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45), darkMat);
    cap.position.y = 0.03;
    head.add(skull, visor, cap);
    rig.add(torso, pack, packLight, head);

    const mkLimb = (x, y, upperGeo, upperMat, endGeo, endMat) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      const upper = new THREE.Mesh(upperGeo, upperMat);
      upper.castShadow = true;
      pivot.add(upper);
      if (endGeo) {
        const end = new THREE.Mesh(endGeo, endMat);
        pivot.add(end);
      }
      rig.add(pivot);
      return pivot;
    };
    // Arms hang from shoulder pivots; hands are small spheres at the cuff.
    this.armL = mkLimb(-0.42, 1.36, new THREE.BoxGeometry(0.18, 0.58, 0.18), suitMat, new THREE.SphereGeometry(0.11, 12, 10), skinMat);
    this.armL.children[0].position.y = -0.28;
    this.armL.children[1].position.y = -0.6;
    this.armR = mkLimb(0.42, 1.36, new THREE.BoxGeometry(0.18, 0.58, 0.18), suitMat, new THREE.SphereGeometry(0.11, 12, 10), skinMat);
    this.armR.children[0].position.y = -0.28;
    this.armR.children[1].position.y = -0.6;
    // Legs hang from hip pivots; shoes are bright pink boxes.
    this.legL = mkLimb(-0.18, 0.74, new THREE.BoxGeometry(0.22, 0.66, 0.22), darkMat, new THREE.BoxGeometry(0.24, 0.14, 0.42), pinkMat);
    this.legL.children[0].position.y = -0.33;
    this.legL.children[1].position.set(0, -0.68, -0.07);
    this.legR = mkLimb(0.18, 0.74, new THREE.BoxGeometry(0.22, 0.66, 0.22), darkMat, new THREE.BoxGeometry(0.24, 0.14, 0.42), pinkMat);
    this.legR.children[0].position.y = -0.33;
    this.legR.children[1].position.set(0, -0.68, -0.07);
    this.runPhase = 0;

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7 }));
    glow.scale.set(3.4, 3.4, 1);
    glow.position.y = 0.9;
    this.player.add(rig, glow);
    this.scene.add(this.player);

    // Shared materials
    this.matLow = new THREE.MeshStandardMaterial({ color: 0xff8a3d, emissive: 0xff8a3d, emissiveIntensity: 0.55, roughness: 0.4 });
    this.matTall = new THREE.MeshStandardMaterial({ color: 0xff2d78, emissive: 0xff2d78, emissiveIntensity: 0.55, roughness: 0.4 });
    this.matCoin = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffd166, emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.2 });
    this.geoLow = new THREE.BoxGeometry(2.0, 1.0, 0.7);
    this.geoDouble = new THREE.BoxGeometry(4.6, 1.0, 0.7);
    this.geoTall = new THREE.BoxGeometry(2.0, 3.4, 0.9);
    this.geoCoin = new THREE.OctahedronGeometry(0.34);

    this.obstacles = [];
    this.coins = [];
    this.reset();
    this.playing = false;
  }

  _buildCity() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x0d1230, roughness: 0.9, metalness: 0.1 });
    const winMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.5 });
    this.city = new THREE.Group();
    for (let i = 0; i < 26; i++) {
      const h = rand(4, 16);
      const w = rand(1.5, 4);
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
      const side = i % 2 === 0 ? -1 : 1;
      b.position.set(side * rand(14, 26), h / 2, -rand(10, 130));
      this.city.add(b);
      if (Math.random() < 0.6) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, h * 0.7, 0.1), winMat);
        strip.position.set(b.position.x + w / 2 + 0.02, h / 2, b.position.z + w / 2);
        this.city.add(strip);
      }
    }
    this.scene.add(this.city);
  }

  reset() {
    for (const o of this.obstacles) this.scene.remove(o.mesh);
    for (const c of this.coins) this.scene.remove(c.mesh);
    this.obstacles = [];
    this.coins = [];
    this.score = 0;
    this.coinsCollected = 0;
    this.lives = 3;
    this.level = 1;
    this.time = 0;
    this.distance = 0;
    this.speed = 13;
    this.lane = 1;
    this.playerX = 0;
    this.jumpY = 0;
    this.vy = 0;
    this.grounded = true;
    this.slideT = 0;
    this.inv = 0;
    this.shake = 0;
    this.spawnT = 1.1;
    this.coinT = 0.6;
    this.player.position.set(0, 0, 0);
    this.playerBody.scale.set(1, 1, 1);
    this.playerBody.rotation.set(0, 0, 0);
    this.runPhase = 0;
    for (const limb of [this.armL, this.armR, this.legL, this.legR]) limb.rotation.set(0, 0, 0);
    this.hud({ showTime: false, showLevel: true, showLives: true });
  }

  start() {
    super.start();
    const best = this.storage.getScore("runner");
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">${this.constructor.meta.genre}</div>
        <h2 class="panel-title">${this.constructor.meta.icon} ${this.constructor.meta.title}</h2>
        <p class="panel-sub">${this.constructor.meta.tagline}</p>
        <div class="controls-grid">
          <div><kbd>←</kbd><kbd>→</kbd><span>Steer</span></div>
          <div><kbd>↑</kbd><kbd>Space</kbd><span>Jump</span></div>
          <div><kbd>↓</kbd><span>Slide</span></div>
        </div>
        ${best ? `<div class="best-badge">Best: ${best.toLocaleString()}</div>` : ""}
        <div class="btn-col">
          <button class="btn btn-primary" data-action="play">▶ Start Run</button>
          <button class="btn btn-ghost" data-action="exit">← Arcade</button>
        </div>
      </div>`);
    this.bindOverlay({
      play: () => this.begin(),
      exit: () => this.exit(),
    });
  }

  begin() {
    this.hideOverlay();
    this.input.clearQueues();
    this.reset();
    this.playing = true;
    this.audio.go();
  }

  _spawnObstacle() {
    const r = Math.random();
    let mesh, w, h, x;
    if (r < 0.38) {
      mesh = new THREE.Mesh(this.geoLow, this.matLow);
      w = 2.0; h = 1.0; x = LANES[randInt(0, 2)];
    } else if (r < 0.74) {
      mesh = new THREE.Mesh(this.geoTall, this.matTall);
      w = 2.0; h = 3.4; x = LANES[randInt(0, 2)];
    } else {
      mesh = new THREE.Mesh(this.geoDouble, this.matLow);
      w = 4.6; h = 1.0; x = LANES[randInt(0, 2)];
    }
    mesh.position.set(x, h / 2, -55);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.obstacles.push({ mesh, w, h, x, z: -55 });
  }

  _spawnCoins() {
    const lane = LANES[randInt(0, 2)];
    const arc = Math.random() < 0.5;
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(this.geoCoin, this.matCoin);
      const y = arc ? 0.7 + Math.sin((i / 4) * Math.PI) * 1.6 : 0.7;
      m.position.set(lane, y, -55 - i * 1.6);
      this.scene.add(m);
      this.coins.push({ mesh: m, z: m.position.z, x: lane, y, spin: rand(2, 5) });
    }
  }

  _hit() {
    if (this.inv > 0) return;
    this.lives -= 1;
    this.inv = 1.6;
    this.shake = 0.6;
    this.audio.hit();
    this.burst(new THREE.Vector3(this.playerX, this.jumpY + 1, 0), 0x22d3ee, 16, 7, 0.6);
    this.hud({ lives: this.lives });
    if (this.lives <= 0) {
      this.audio.explode();
      this.playing = false;
      this.end();
    }
  }

  update(dt, t) {
    // Menu / idle animation
    this.gridTex.offset.y -= dt * 0.35;
    if (!this.playing) {
      this.player.position.y = Math.sin(t * 2) * 0.06;
      this.playerBody.rotation.y += dt * 0.8;
      const idle = Math.sin(t * 2.2) * 0.18;
      this.armL.rotation.x = idle;
      this.armR.rotation.x = -idle;
      this.legL.rotation.x = -idle * 0.5;
      this.legR.rotation.x = idle * 0.5;
      this.orbitCamera(dt, new THREE.Vector3(0, 5.1, 7.6), new THREE.Vector3(0, 1.4, -8));
      return;
    }
    if (this.paused || this.over) return;

    this.time += dt;
    this.distance += this.speed * dt;
    this.level = 1 + Math.floor(this.distance / 320);
    this.speed = Math.min(34, 13 + this.level * 1.15);
    this.score = this.distance + this.coinsCollected * 10;
    this.hud({ score: this.score, level: this.level, lives: this.lives });

    // ---- input ----
    if (this.input.pressed("left") && this.lane > 0) {
      this.lane -= 1;
      this.audio.whoosh();
    }
    if (this.input.pressed("right") && this.lane < 2) {
      this.lane += 1;
      this.audio.whoosh();
    }
    const swipe = this.input.swipe();
    if (swipe === "left" && this.lane > 0) this.lane -= 1;
    if (swipe === "right" && this.lane < 2) this.lane += 1;

    if ((this.input.pressed("jump") || swipe === "up") && this.grounded) {
      this.vy = 10.5;
      this.grounded = false;
      this.slideT = 0;
      this.audio.jump();
    }
    if ((this.input.isDown("down") || swipe === "down") && this.grounded) {
      if (this.slideT <= 0) this.audio.whoosh();
      this.slideT = 0.55;
    }

    // ---- player physics ----
    this.playerX = damp(this.playerX, LANES[this.lane], 12, dt);
    if (!this.grounded) {
      this.vy -= 26 * dt;
      this.jumpY += this.vy * dt;
      if (this.jumpY <= 0) {
        this.jumpY = 0;
        this.vy = 0;
        this.grounded = true;
        this.audio.land();
      }
    }
    if (this.slideT > 0) this.slideT -= dt;
    this.player.position.x = this.playerX;
    this.player.position.y = this.jumpY;
    const targetScaleY = this.slideT > 0 ? 0.42 : 1;
    this.playerBody.scale.y = damp(this.playerBody.scale.y, targetScaleY, 18, dt);
    this.playerBody.rotation.z = damp(this.playerBody.rotation.z, this.slideT > 0 ? -0.5 : 0, 12, dt);
    if (this.inv > 0) {
      this.inv -= dt;
      this.playerBody.visible = Math.floor(t * 14) % 2 === 0;
    } else {
      this.playerBody.visible = true;
    }

    // Limb animation: sprint cycle on the ground, tuck in air, stretch on slide.
    if (this.slideT > 0) {
      this.legL.rotation.x = -1.15;
      this.legR.rotation.x = -0.95;
      this.armL.rotation.x = 0.7;
      this.armR.rotation.x = 0.85;
    } else if (!this.grounded) {
      this.legL.rotation.x = -0.75;
      this.legR.rotation.x = 0.4;
      this.armL.rotation.x = -2.4;
      this.armR.rotation.x = -2.1;
      this.armL.rotation.z = 0.5;
      this.armR.rotation.z = -0.5;
    } else {
      this.armL.rotation.z = 0;
      this.armR.rotation.z = 0;
      this.runPhase += dt * (9 + this.speed * 0.45);
      const swing = Math.sin(this.runPhase) * 0.9;
      this.legL.rotation.x = swing;
      this.legR.rotation.x = -swing;
      this.armL.rotation.x = -swing * 0.85;
      this.armR.rotation.x = swing * 0.85;
    }

    // ---- world scroll ----
    this.gridTex.offset.y -= dt * (this.speed / 22);
    const dz = this.speed * dt;

    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this._spawnObstacle();
      const gap = Math.max(0.55, 1.35 - this.level * 0.06);
      this.spawnT = gap + Math.random() * 0.5;
    }
    this.coinT -= dt;
    if (this.coinT <= 0) {
      this._spawnCoins();
      this.coinT = rand(1.2, 2.6);
    }

    // Move + collide obstacles
    const pHalf = 0.42;
    const pTop = this.jumpY + (this.slideT > 0 ? 0.42 : 0.95);
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      o.z += dz;
      o.mesh.position.z = o.z;
      if (o.z > 9) {
        this.scene.remove(o.mesh);
        this.obstacles.splice(i, 1);
        continue;
      }
      if (this.inv <= 0 && Math.abs(o.z) < 0.85 && Math.abs(o.x - this.playerX) < pHalf + o.w / 2) {
        if (this.jumpY < o.h) {
          this._hit();
          // knock the obstacle away so it doesn't multi-hit
          o.z = 99;
        }
      }
    }

    // Move + collect coins
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.z += dz;
      c.mesh.position.z = c.z;
      c.mesh.rotation.y += dt * c.spin;
      c.mesh.position.y = c.y + Math.sin(t * 3 + c.z * 0.3) * 0.08;
      if (c.z > 9) {
        this.scene.remove(c.mesh);
        this.coins.splice(i, 1);
        continue;
      }
      if (Math.abs(c.z) < 0.9 && Math.abs(c.x - this.playerX) < 0.85 && Math.abs(c.mesh.position.y - (this.jumpY + 0.6)) < 1.2) {
        this.coinsCollected += 1;
        this.audio.coin();
        this.burst(c.mesh.position, 0xffd166, 8, 4.5, 0.45);
        this.scene.remove(c.mesh);
        this.coins.splice(i, 1);
      }
    }

    // ---- camera (orbit-able perspective) ----
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const sh = this.shake * 0.35;
    this.orbitCamera(
      dt,
      new THREE.Vector3((Math.random() - 0.5) * sh, 5.1 + (Math.random() - 0.5) * sh, 7.6),
      new THREE.Vector3(this.playerX * 0.5, 1.4, -8)
    );
  }
}
