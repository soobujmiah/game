import * as THREE from "three";
import { GameBase } from "../core/gamebase.js";
import { rand, randInt, clamp, lerp, damp, choice, makeGlowTexture } from "../core/utils.js";

export default class StarBlaster extends GameBase {
  static meta = {
    id: "shooter",
    title: "Star Blaster",
    tagline: "Blast asteroids and survive the deep-space storm.",
    icon: "🚀",
    color: "#ff2d78",
    genre: "Shooter",
    difficulty: "Hard",
    controls: "← → ↑ ↓ move · Space fire · auto-fire on",
  };

  constructor(ctx) {
    super(ctx);
    this.scene.background = new THREE.Color(0x03040c);
    this.scene.fog = new THREE.Fog(0x03040c, 40, 120);
    this.addLights({ ambient: 0.6, dir: 1.1, dirPos: [5, 12, 6] });

    this._buildStars();

    // Ship — detailed 3D fighter: tapered fuselage, nose cone, glossy
    // cockpit, swept wings with nav lights, twin cannons, tail fins and a
    // flickering engine flame.
    this.ship = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 0.45, roughness: 0.25, metalness: 0.65 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xff2d78, emissive: 0xff2d78, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.5 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b2438, roughness: 0.35, metalness: 0.75 });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.52, 1.9, 12), hullMat);
    body.rotation.x = -Math.PI / 2;
    body.position.z = -0.1;
    body.castShadow = true;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.95, 12), hullMat);
    nose.rotation.x = -Math.PI / 2;
    nose.position.z = -1.5;
    nose.castShadow = true;
    const cockpit = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0xff8ac2, emissive: 0xff2d78, emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.9 })
    );
    cockpit.scale.set(0.85, 0.65, 1.7);
    cockpit.position.set(0, 0.34, -0.35);
    const finV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.55), wingMat);
    finV.position.set(0, 0.38, 0.8);
    const finH = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.45), wingMat);
    finH.position.set(0, 0.12, 0.85);
    this.ship.add(body, nose, cockpit, finV, finH);

    const navMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.1, 0.62), wingMat);
      wing.position.set(side * 1.05, -0.05, 0.55);
      wing.rotation.y = side * -0.48;
      wing.castShadow = true;
      const nav = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), navMat);
      nav.position.set(side * 1.72, -0.05, 0.92);
      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.95, 8), darkMat);
      cannon.rotation.x = Math.PI / 2;
      cannon.position.set(side * 0.58, -0.12, -0.95);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 8), navMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(side * 0.58, -0.12, -1.4);
      this.ship.add(wing, nav, cannon, tip);
    }

    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 0.85 });
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.15, 12), flameMat);
    this.flame.rotation.x = Math.PI / 2;
    this.flame.position.z = 1.45;
    const flameInner = new THREE.Mesh(
      new THREE.ConeGeometry(0.17, 0.8, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.95 })
    );
    flameInner.rotation.x = Math.PI / 2;
    flameInner.position.z = 1.3;
    this.flameInner = flameInner;
    this.ship.add(this.flame, flameInner);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(64, "rgba(34,211,238,0.8)", "rgba(34,211,238,0)"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(4, 4, 1);
    glow.position.z = 0.6;
    this.ship.add(glow);
    this.shipEngine = glow;
    this.scene.add(this.ship);

    // Shield bubble
    this.shield = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
    );
    this.shield.visible = false;
    this.scene.add(this.shield);

    // Pools
    this.laserGeo = new THREE.BoxGeometry(0.12, 0.12, 1.8);
    this.laserMat = new THREE.MeshBasicMaterial({ color: 0x7ff7ff });
    this.laserMatEnemy = new THREE.MeshBasicMaterial({ color: 0xff5a5a });
    this.asteroidGeo = new THREE.DodecahedronGeometry(1, 0);
    this.asteroidMat = new THREE.MeshStandardMaterial({ color: 0x8a7f8f, roughness: 0.85, metalness: 0.15, emissive: 0x2a2230, emissiveIntensity: 0.4 });
    this.droneGeo = new THREE.OctahedronGeometry(0.7, 0);
    this.droneMat = new THREE.MeshStandardMaterial({ color: 0xff2d78, emissive: 0xff2d78, emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.5 });
    this.powerGeo = new THREE.OctahedronGeometry(0.55, 0);

    this.lasers = [];
    this.enemies = [];
    this.powerups = [];
    this.particles = [];

    this.camera.position.set(0, 3.4, 7.5);
    this.camera.lookAt(0, 0.4, -10);
    this.reset();
    this.playing = false;
  }

  _buildStars() {
    const count = 900;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rand(-90, 90);
      pos[i * 3 + 1] = rand(-60, 60);
      pos[i * 3 + 2] = rand(-140, 10);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, sizeAttenuation: true, transparent: true, opacity: 0.85 })
    );
    this.scene.add(this.stars);
    // A few coloured nebula sprites
    const nebTex = makeGlowTexture(128, "rgba(139,92,246,0.5)", "rgba(139,92,246,0)");
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: nebTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: rand(0.25, 0.5) }));
      const sc = rand(30, 70);
      s.scale.set(sc, sc, 1);
      s.position.set(rand(-60, 60), rand(-30, 40), rand(-120, -60));
      this.scene.add(s);
    }
  }

  reset() {
    for (const l of this.lasers) this.scene.remove(l.mesh);
    for (const e of this.enemies) this.scene.remove(e.mesh);
    for (const p of this.powerups) this.scene.remove(p.mesh);
    for (const p of this.particles) this.scene.remove(p.mesh);
    this.lasers = [];
    this.enemies = [];
    this.powerups = [];
    this.particles = [];
    this.score = 0;
    this.lives = 3;
    this.time = 0;
    this.level = 1;
    this.shipX = 0;
    this.shipY = 0;
    this.velX = 0;
    this.velY = 0;
    this.fireT = 0;
    this.spawnT = 0.8;
    this.powerT = 6;
    this.rapid = 0;
    this.shieldT = 0;
    this.inv = 0;
    this.shake = 0;
    this.ship.position.set(0, 0, 0);
    this.hud({ showLives: true, showLevel: true, showTime: true });
  }

  start() {
    super.start();
    const best = this.storage.getScore("shooter");
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">${this.constructor.meta.genre}</div>
        <h2 class="panel-title">${this.constructor.meta.icon} ${this.constructor.meta.title}</h2>
        <p class="panel-sub">${this.constructor.meta.tagline}</p>
        <div class="controls-grid">
          <div><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd><span>Move</span></div>
          <div><kbd>Space</kbd><span>Fire</span></div>
          <div><kbd>P</kbd><span>Pause</span></div>
        </div>
        ${best ? `<div class="best-badge">Best: ${best.toLocaleString()}</div>` : ""}
        <div class="btn-col">
          <button class="btn btn-primary" data-action="play">▶ Launch</button>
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

  _fire() {
    const geo = this.laserGeo;
    const mesh = new THREE.Mesh(geo, this.laserMat);
    mesh.position.set(this.shipX, this.shipY, -1);
    this.scene.add(mesh);
    this.lasers.push({ mesh, z: -1, enemy: false });
    this.audio.laser();
    this.burst(new THREE.Vector3(this.shipX, this.shipY, -1.6), 0x7ff7ff, 2, 2, 0.16);
  }

  _spawnAsteroid() {
    const big = Math.random() < 0.22;
    const r = big ? rand(1.3, 1.9) : rand(0.55, 1.0);
    const mesh = new THREE.Mesh(this.asteroidGeo, this.asteroidMat);
    mesh.scale.setScalar(r);
    mesh.position.set(rand(-9, 9), rand(-4.5, 4.5), -70);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.enemies.push({
      mesh,
      type: "asteroid",
      r,
      hp: big ? 3 : 1,
      vx: rand(-1.2, 1.2),
      vy: rand(-0.6, 0.6),
      vz: rand(9, 15),
      spin: new THREE.Vector3(rand(-2, 2), rand(-2, 2), rand(-2, 2)),
    });
  }

  _spawnDrone() {
    const mesh = new THREE.Mesh(this.droneGeo, this.droneMat);
    mesh.position.set(rand(-8, 8), rand(-3.5, 3.5), -70);
    this.scene.add(mesh);
    this.enemies.push({
      mesh,
      type: "drone",
      r: 0.8,
      hp: 2,
      baseX: mesh.position.x,
      baseY: mesh.position.y,
      phase: rand(0, Math.PI * 2),
      vz: rand(7, 11),
      fireT: rand(1.5, 3),
      spin: new THREE.Vector3(0, 3, 0),
    });
  }

  _spawnPowerup() {
    const kinds = ["rapid", "shield", "life"];
    const kind = choice(kinds);
    const colors = { rapid: 0xffd166, shield: 0x22d3ee, life: 0x34d399 };
    const mesh = new THREE.Mesh(
      this.powerGeo,
      new THREE.MeshStandardMaterial({ color: colors[kind], emissive: colors[kind], emissiveIntensity: 1.1, roughness: 0.2, metalness: 0.5 })
    );
    mesh.position.set(rand(-7, 7), rand(-3, 3), -60);
    this.scene.add(mesh);
    this.powerups.push({ mesh, kind, z: -60 });
  }

  _burst(pos, color = 0xffd166, n = 14, speed = 7) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.16, 0.16),
        new THREE.MeshBasicMaterial({ color, transparent: true })
      );
      m.position.copy(pos);
      const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(speed * 0.4, speed));
      this.scene.add(m);
      this.particles.push({ mesh: m, vel: v, life: rand(0.4, 0.9) });
    }
  }

  _hitPlayer() {
    if (this.inv > 0) return;
    if (this.shieldT > 0) {
      this.shieldT = 0;
      this.shield.visible = false;
      this.inv = 1.2;
      this.audio.hit();
      this._burst(this.ship.position, 0x22d3ee, 20, 9);
      return;
    }
    this.lives -= 1;
    this.inv = 1.6;
    this.shake = 0.7;
    this.audio.explode();
    this._burst(this.ship.position, 0xff2d78, 26, 11);
    this.hud({ lives: this.lives });
    if (this.lives <= 0) {
      this.playing = false;
      this.end();
    }
  }

  update(dt, t) {
    // starfield parallax
    this.stars.position.z = (t * 2) % 20;

    // particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 5;
      p.mesh.material.opacity = Math.max(0, p.life);
      p.mesh.material.transparent = true;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }

    if (!this.playing) {
      this.ship.position.y = Math.sin(t * 2) * 0.15;
      this.ship.rotation.z = Math.sin(t * 1.5) * 0.1;
      if (this.flame) this.flame.scale.set(1, 0.85 + Math.sin(t * 43) * 0.3, 1);
      this.orbitCamera(dt, new THREE.Vector3(0, 3.4, 7.5), new THREE.Vector3(0, 0.4, -10));
      return;
    }
    if (this.paused || this.over) return;

    this.time += dt;
    this.level = 1 + Math.floor(this.time / 18);
    this.score += dt * 2;
    this.hud({ score: this.score, level: this.level, lives: this.lives, time: this.time });

    // ---- movement ----
    const sens = 14 * this.ctx.settings.sensitivity;
    let ax = 0;
    let ay = 0;
    if (this.input.isDown("left")) ax -= 1;
    if (this.input.isDown("right")) ax += 1;
    if (this.input.isDown("up")) ay += 1;
    if (this.input.isDown("down")) ay -= 1;
    const sw = this.input.swipe();
    this.velX = damp(this.velX, ax * sens, 10, dt);
    this.velY = damp(this.velY, ay * sens * 0.7, 10, dt);
    this.shipX = clamp(this.shipX + this.velX * dt, -9.5, 9.5);
    this.shipY = clamp(this.shipY + this.velY * dt, -4.6, 4.6);
    this.ship.position.x = this.shipX;
    this.ship.position.y = this.shipY;
    this.ship.rotation.z = damp(this.ship.rotation.z, -this.velX * 0.03, 10, dt);
    this.ship.rotation.x = damp(this.ship.rotation.x, this.velY * 0.02, 10, dt);
    this.shipEngine.scale.setScalar(4 + Math.sin(t * 20) * 0.5);
    if (this.flame) {
      const flick = 0.85 + Math.sin(t * 43) * 0.3;
      this.flame.scale.set(1, flick, 1);
      this.flameInner.scale.set(1, 0.8 + Math.sin(t * 51 + 1) * 0.35, 1);
    }

    if (this.inv > 0) {
      this.inv -= dt;
      this.ship.visible = Math.floor(t * 14) % 2 === 0;
    } else {
      this.ship.visible = true;
    }

    // shield
    if (this.shieldT > 0) {
      this.shieldT -= dt;
      this.shield.visible = true;
      this.shield.position.copy(this.ship.position);
      this.shield.material.opacity = 0.12 + Math.sin(t * 8) * 0.06;
      this.shield.rotation.y += dt;
    } else {
      this.shield.visible = false;
    }
    if (this.rapid > 0) this.rapid -= dt;

    // ---- firing ----
    this.fireT -= dt;
    const cooldown = this.rapid > 0 ? 0.11 : 0.22;
    if ((this.input.isDown("shoot") || this.input.isDown("action") || true) && this.fireT <= 0) {
      this._fire();
      this.fireT = cooldown;
    }

    // ---- spawning ----
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      if (Math.random() < 0.28 && this.level >= 2) this._spawnDrone();
      else this._spawnAsteroid();
      this.spawnT = Math.max(0.28, 0.9 - this.level * 0.06);
    }
    this.powerT -= dt;
    if (this.powerT <= 0) {
      this._spawnPowerup();
      this.powerT = rand(9, 15);
    }

    // ---- lasers ----
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.z -= 62 * dt;
      l.mesh.position.z = l.z;
      if (l.z < -90) {
        this.scene.remove(l.mesh);
        this.lasers.splice(i, 1);
      }
    }

    // ---- enemies ----
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const m = e.mesh;
      if (e.type === "asteroid") {
        m.position.z += e.vz * dt;
        m.position.x += e.vx * dt;
        m.position.y += e.vy * dt;
        m.rotation.x += e.spin.x * dt;
        m.rotation.y += e.spin.y * dt;
        m.rotation.z += e.spin.z * dt;
      } else {
        e.phase += dt * 2;
        m.position.z += e.vz * dt;
        m.position.x = e.baseX + Math.sin(e.phase) * 3.2;
        m.position.y = e.baseY + Math.cos(e.phase * 1.4) * 1.8;
        m.rotation.y += e.spin.y * dt;
        m.rotation.x += dt * 2;
        // drone fires at the player
        e.fireT -= dt;
        if (e.fireT <= 0 && m.position.z > -50) {
          e.fireT = rand(2, 3.4);
          const shot = new THREE.Mesh(this.laserGeo, this.laserMatEnemy);
          shot.position.copy(m.position);
          this.scene.add(shot);
          this.lasers.push({ mesh: shot, z: m.position.z, enemy: true, target: new THREE.Vector3(this.shipX, this.shipY, 0) });
          this.audio.laser();
        }
      }

      if (m.position.z > 9) {
        this.scene.remove(m);
        this.enemies.splice(i, 1);
        continue;
      }

      // laser collisions
      for (let j = this.lasers.length - 1; j >= 0; j--) {
        const l = this.lasers[j];
        if (l.enemy) continue;
        const dx = l.mesh.position.x - m.position.x;
        const dy = l.mesh.position.y - m.position.y;
        const dz = l.z - m.position.z;
        if (dx * dx + dy * dy + dz * dz < (e.r + 0.6) * (e.r + 0.6)) {
          this.scene.remove(l.mesh);
          this.lasers.splice(j, 1);
          e.hp -= 1;
          if (e.hp <= 0) {
            this._burst(m.position, e.type === "drone" ? 0xff2d78 : 0xffd166, e.type === "drone" ? 22 : 16, 9);
            this.audio.explode();
            this.score += e.type === "drone" ? 30 : e.r > 1.2 ? 25 : 10;
            this.scene.remove(m);
            this.enemies.splice(i, 1);
          } else {
            this.audio.hit();
            this._burst(m.position, 0xffffff, 6, 5);
          }
          break;
        }
      }
      if (!this.enemies[i] || this.enemies[i] !== e) continue;

      // player collision
      const pdx = m.position.x - this.shipX;
      const pdy = m.position.y - this.shipY;
      const pdz = m.position.z;
      const pr = e.r + 0.7;
      if (pdx * pdx + pdy * pdy + pdz * pdz < pr * pr) {
        this._burst(m.position, 0xff8a3d, 18, 8);
        this.scene.remove(m);
        this.enemies.splice(i, 1);
        this._hitPlayer();
      }
    }

    // enemy shots
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      if (!l.enemy) continue;
      const dir = l.target.clone().sub(l.mesh.position).normalize();
      l.mesh.position.addScaledVector(dir, 26 * dt);
      l.mesh.lookAt(l.target);
      l.z = l.mesh.position.z;
      const dx = l.mesh.position.x - this.shipX;
      const dy = l.mesh.position.y - this.shipY;
      const dz = l.mesh.position.z;
      if (dx * dx + dy * dy + dz * dz < 1.1) {
        this.scene.remove(l.mesh);
        this.lasers.splice(i, 1);
        this._hitPlayer();
        continue;
      }
      if (l.mesh.position.z > 6) {
        this.scene.remove(l.mesh);
        this.lasers.splice(i, 1);
      }
    }

    // ---- powerups ----
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const p = this.powerups[i];
      p.z += 12 * dt;
      p.mesh.position.z = p.z;
      p.mesh.rotation.y += dt * 3;
      p.mesh.rotation.x += dt * 1.5;
      if (p.z > 8) {
        this.scene.remove(p.mesh);
        this.powerups.splice(i, 1);
        continue;
      }
      const dx = p.mesh.position.x - this.shipX;
      const dy = p.mesh.position.y - this.shipY;
      const dz = p.z;
      if (dx * dx + dy * dy + dz * dz < 2.6) {
        if (p.kind === "rapid") {
          this.rapid = 8;
          this.audio.powerup();
        } else if (p.kind === "shield") {
          this.shieldT = 8;
          this.audio.powerup();
        } else {
          this.lives = Math.min(5, this.lives + 1);
          this.audio.powerup();
          this.hud({ lives: this.lives });
        }
        this.score += 15;
        this._burst(p.mesh.position, 0x34d399, 16, 7);
        this.scene.remove(p.mesh);
        this.powerups.splice(i, 1);
      }
    }

    // ---- camera (orbit-able perspective) ----
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const sh = this.shake * 0.3;
    this.orbitCamera(
      dt,
      new THREE.Vector3(this.shipX * 0.25 + (Math.random() - 0.5) * sh, 3.4 + this.shipY * 0.2 + (Math.random() - 0.5) * sh, 7.5),
      new THREE.Vector3(this.shipX * 0.5, 0.4 + this.shipY * 0.3, -10)
    );
  }
}
