import * as THREE from "three";
import { GameBase } from "../core/gamebase.js";
import { rand, clamp, damp } from "../core/utils.js";
import { toast } from "../core/ui.js";

// Dariyabandha (দাড়িয়াবান্দা) — a traditional Bangladeshi courtyard game.
// You are the raider in green: cross every defender line to the flag at the
// far end, then sprint back home without being tagged.

const LINES_Z = [-12, -8, -4, 0, 4, 8, 12];
const X_RANGE = 5.8;
const X_LIMIT = 6.2;
const Z_MIN = -16;
const Z_MAX = 16.4;
const START_POS = new THREE.Vector3(0, 0, 14.5);
const FLAG_POS = new THREE.Vector3(0, 0, -16.6);

// Shared geometry/material cache for the little 3D players.
const GEO = {
  torso: new THREE.BoxGeometry(0.58, 0.7, 0.34),
  stripe: new THREE.BoxGeometry(0.6, 0.13, 0.36),
  head: new THREE.SphereGeometry(0.26, 18, 14),
  hair: new THREE.SphereGeometry(0.275, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
  sleeve: new THREE.BoxGeometry(0.19, 0.3, 0.19),
  arm: new THREE.BoxGeometry(0.15, 0.46, 0.15),
  hand: new THREE.SphereGeometry(0.09, 10, 8),
  shorts: new THREE.BoxGeometry(0.27, 0.32, 0.27),
  leg: new THREE.BoxGeometry(0.17, 0.52, 0.17),
  foot: new THREE.BoxGeometry(0.18, 0.1, 0.34),
};
const matCache = new Map();
function flatMat(color, emissiveIntensity = 0.12) {
  const key = `${color}|${emissiveIntensity}`;
  if (!matCache.has(key)) {
    matCache.set(
      key,
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity,
        roughness: 0.55,
        metalness: 0.1,
      })
    );
  }
  return matCache.get(key);
}
const SKIN = () => flatMat(0xf2c9a0, 0.05);
const HAIR = () => flatMat(0x241a16, 0.02);
const DARK = () => flatMat(0x2b2b33, 0.02);

function angleLerp(cur, target, dt, rate = 12) {
  let diff = (target - cur) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return cur + diff * Math.min(1, dt * rate);
}

export default class Dariyabandha extends GameBase {
  static meta = {
    id: "dariyabandha",
    title: "Dariyabandha",
    tagline: "দাড়িয়াবান্দা — cross the lines, grab the flag, race home!",
    icon: "🇧🇩",
    color: "#22c55e",
    genre: "Bangladeshi",
    difficulty: "Medium",
    controls: "WASD / Arrows / drag to move · Space dash · drag/QE rotates view",
  };

  constructor(ctx) {
    super(ctx);
    this.scene.background = new THREE.Color(0x9fd4ff);
    this.scene.fog = new THREE.Fog(0x9fd4ff, 45, 130);
    this.addLights({ ambient: 0.65, dir: 1.5, dirPos: [12, 24, 10] });

    this._buildGround();
    this._buildCourt();
    this._buildScenery();

    // Player (green jersey, red shorts — Bangladesh colours)
    this.player = this._makePerson(0x0a8a4b, 0xd43d2a);
    this.scene.add(this.player.group);

    this.defenders = [];
    this.reset();
    this.playing = false;
  }

  // ---- scenery ---------------------------------------------------------
  _flagTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 160;
    const g = c.getContext("2d");
    g.fillStyle = "#006a4e";
    g.fillRect(0, 0, 256, 160);
    g.fillStyle = "#f42a41";
    g.beginPath();
    g.arc(110, 80, 48, 0, Math.PI * 2);
    g.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildGround() {
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.MeshStandardMaterial({ color: 0x3d8b4f, roughness: 1 })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    this.scene.add(grass);

    // Mowed grass patches for texture.
    const patchMat = new THREE.MeshStandardMaterial({ color: 0x35793f, roughness: 1 });
    const patchMat2 = new THREE.MeshStandardMaterial({ color: 0x47985a, roughness: 1 });
    for (let i = 0; i < 26; i++) {
      const r = rand(1.5, 4);
      const p = new THREE.Mesh(new THREE.CircleGeometry(r, 20), i % 2 ? patchMat : patchMat2);
      p.rotation.x = -Math.PI / 2;
      p.position.set(rand(-30, 30), 0.012, rand(-32, 32));
      if (Math.abs(p.position.x) < 9 && Math.abs(p.position.z) < 19) continue;
      p.receiveShadow = true;
      this.scene.add(p);
    }
  }

  _buildCourt() {
    const dirt = new THREE.Mesh(
      new THREE.PlaneGeometry(14.6, 36),
      new THREE.MeshStandardMaterial({ color: 0xc9a06b, roughness: 0.95 })
    );
    dirt.rotation.x = -Math.PI / 2;
    dirt.position.y = 0.03;
    dirt.receiveShadow = true;
    this.scene.add(dirt);

    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.15 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xd43d2a, roughness: 0.6, emissive: 0xd43d2a, emissiveIntensity: 0.25 });

    // Side boundaries
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 36), whiteMat);
      side.position.set(sx * 7.15, 0.06, 0);
      side.receiveShadow = true;
      this.scene.add(side);
    }
    // Defender lines (centre line in red)
    for (const z of LINES_Z) {
      const isMid = z === 0;
      const line = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.07, isMid ? 0.5 : 0.34), isMid ? redMat : whiteMat);
      line.position.set(0, 0.07, z);
      line.receiveShadow = true;
      this.scene.add(line);
    }
    // End line (the flag end glows gold)
    this.endLineMat = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffd166, emissiveIntensity: 0.7, roughness: 0.4 });
    const endLine = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.09, 0.45), this.endLineMat);
    endLine.position.set(0, 0.08, -15.8);
    this.scene.add(endLine);
    // Home line at the start
    const homeLine = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.08, 0.4), whiteMat);
    homeLine.position.set(0, 0.07, 16.2);
    this.scene.add(homeLine);

    // Bangladesh flag on a pole at the far end
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.09, 4.4, 10),
      new THREE.MeshStandardMaterial({ color: 0x8a6b45, roughness: 0.7 })
    );
    pole.position.set(0, 2.2, FLAG_POS.z);
    pole.castShadow = true;
    this.scene.add(pole);
    const flagGeo = new THREE.PlaneGeometry(2.3, 1.45);
    flagGeo.translate(1.15, 0, 0);
    this.flag = new THREE.Mesh(
      flagGeo,
      new THREE.MeshStandardMaterial({ map: this._flagTexture(), side: THREE.DoubleSide, roughness: 0.8, emissive: 0x06402e, emissiveIntensity: 0.35 })
    );
    this.flag.position.set(0.08, 3.55, FLAG_POS.z);
    this.flag.castShadow = true;
    this.scene.add(this.flag);

    // Gold ring that appears once the flag is captured.
    this.flagRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.09, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffd166, emissiveIntensity: 1.3 })
    );
    this.flagRing.rotation.x = Math.PI / 2;
    this.flagRing.position.set(0, 0.12, FLAG_POS.z + 0.7);
    this.flagRing.visible = false;
    this.scene.add(this.flagRing);
  }

  _makeTree(x, z, s = 1) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18 * s, 0.28 * s, 2.2 * s, 8),
      new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.9 })
    );
    trunk.position.y = 1.1 * s;
    trunk.castShadow = true;
    g.add(trunk);
    const greens = [0x2e7d46, 0x37914f, 0x2a6e3e];
    for (let i = 0; i < 3; i++) {
      const blob = new THREE.Mesh(
        new THREE.SphereGeometry(rand(1.1, 1.6) * s, 14, 12),
        new THREE.MeshStandardMaterial({ color: greens[i % 3], roughness: 0.9 })
      );
      blob.position.set(rand(-0.7, 0.7) * s, (2.6 + i * 0.8) * s, rand(-0.7, 0.7) * s);
      blob.castShadow = true;
      g.add(blob);
    }
    g.position.set(x, 0, z);
    this.scene.add(g);
  }

  _makeHouse(x, z, rotY, wallColor) {
    const g = new THREE.Group();
    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 2.1, 2.7),
      new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.9 })
    );
    walls.position.y = 1.05;
    walls.castShadow = true;
    walls.receiveShadow = true;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(2.7, 1.5, 4),
      new THREE.MeshStandardMaterial({ color: 0x8a4b2a, roughness: 0.9 })
    );
    roof.position.y = 2.85;
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1, 1, 0.85);
    roof.castShadow = true;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.3, 0.08), DARK());
    door.position.set(0, 0.65, 1.38);
    g.add(walls, roof, door);
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    this.scene.add(g);
  }

  _buildScenery() {
    const treeSpots = [
      [-11, -14], [11, -12], [-13, -4], [12.5, 2], [-11.5, 9], [13, 13],
      [-16, -18], [16, -17], [-15, 18], [15, 19], [-19, 3], [19, -9],
    ];
    for (const [x, z] of treeSpots) this._makeTree(x, z, rand(0.9, 1.5));
    this._makeHouse(-12.5, -7, Math.PI / 2.4, 0xe8d9b0);
    this._makeHouse(12.5, 7, -Math.PI / 2.4, 0xd9e6f0);
    this._makeHouse(-13, 15, Math.PI / 2.2, 0xf0d9c8);
  }

  // ---- people ------------------------------------------------------------
  _makePerson(shirtColor, shortsColor) {
    const group = new THREE.Group();
    const shirt = flatMat(shirtColor, 0.18);
    const shorts = flatMat(shortsColor, 0.08);
    const skin = SKIN();

    const torso = new THREE.Mesh(GEO.torso, shirt);
    torso.position.y = 1.1;
    const stripe = new THREE.Mesh(GEO.stripe, flatMat(0xffffff, 0.3));
    stripe.position.y = 1.24;
    const head = new THREE.Mesh(GEO.head, skin);
    head.position.y = 1.68;
    const hair = new THREE.Mesh(GEO.hair, HAIR());
    hair.position.y = 1.72;
    group.add(torso, stripe, head, hair);

    const mkArm = (sx) => {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.4, 1.38, 0);
      const sleeve = new THREE.Mesh(GEO.sleeve, shirt);
      sleeve.position.y = -0.14;
      const arm = new THREE.Mesh(GEO.arm, skin);
      arm.position.y = -0.48;
      const hand = new THREE.Mesh(GEO.hand, skin);
      hand.position.y = -0.74;
      pivot.add(sleeve, arm, hand);
      group.add(pivot);
      return pivot;
    };
    const mkLeg = (sx) => {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.18, 0.76, 0);
      const sh = new THREE.Mesh(GEO.shorts, shorts);
      sh.position.y = -0.13;
      const leg = new THREE.Mesh(GEO.leg, skin);
      leg.position.y = -0.48;
      const foot = new THREE.Mesh(GEO.foot, DARK());
      foot.position.set(0, -0.72, 0.06);
      pivot.add(sh, leg, foot);
      group.add(pivot);
      return pivot;
    };

    const person = {
      group,
      armL: mkArm(-1),
      armR: mkArm(1),
      legL: mkLeg(-1),
      legR: mkLeg(1),
      phase: rand(0, 6),
    };
    group.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    return person;
  }

  _animatePerson(p, speed, dt) {
    if (speed > 0.05) p.phase += dt * (4 + speed * 1.5);
    const swing = Math.sin(p.phase) * clamp(speed / 6, 0, 1) * 0.8;
    p.legL.rotation.x = swing;
    p.legR.rotation.x = -swing;
    p.armL.rotation.x = -swing * 0.85;
    p.armR.rotation.x = swing * 0.85;
  }

  // ---- game state ---------------------------------------------------------
  reset() {
    this.score = 0;
    this.lives = 3;
    this.level = 1;
    this.time = 0;
    this.phase = "out"; // "out" = heading to the flag, "back" = racing home
    this.inv = 1.2;
    this.dashT = 0;
    this.dashCd = 0;
    this._setupDefenders();
    this._resetPlayer();
    this.hud({ showLives: true, showLevel: true, showTime: true });
  }

  _setupDefenders() {
    for (const d of this.defenders) this.scene.remove(d.person.group);
    this.defenders = [];
    const count = Math.min(LINES_Z.length, 4 + this.level);
    const idxs = [];
    for (let k = 0; k < count; k++) idxs.push(Math.round((k * (LINES_Z.length - 1)) / Math.max(1, count - 1)));
    for (const idx of idxs) {
      const person = this._makePerson(0x2563eb, 0xf3f4f6);
      this.scene.add(person.group);
      const z = LINES_Z[idx];
      const x = rand(-X_RANGE, X_RANGE);
      person.group.position.set(x, 0, z);
      this.defenders.push({
        person,
        z,
        x,
        dir: Math.random() < 0.5 ? 1 : -1,
        speed: Math.min(6.2, rand(1.9, 2.7) + this.level * 0.42),
        range: rand(4.4, X_RANGE),
      });
    }
  }

  _resetPlayer() {
    this.playerPos = START_POS.clone();
    this.player.group.position.copy(this.playerPos);
    this.player.group.rotation.y = Math.PI; // face the flag (-z)
    this.phase = "out";
    this.flagRing.visible = false;
    this.dashT = 0;
    this.dashCd = 0;
  }

  start() {
    super.start();
    const best = this.storage.getScore("dariyabandha");
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">Bangladeshi Traditional Game</div>
        <h2 class="panel-title">${this.constructor.meta.icon} Dariyabandha</h2>
        <p class="panel-sub">You are the green raider. Dash past the blue defenders on every line, touch the flag at the far end, then race back home — without getting tagged!</p>
        <div class="controls-grid">
          <div><kbd>WASD</kbd><kbd>←↑↓→</kbd><span>Move</span></div>
          <div><kbd>Drag</kbd><span>Move on touch / mouse</span></div>
          <div><kbd>Space</kbd><span>Dash</span></div>
          <div><kbd>Drag</kbd><kbd>Q</kbd><kbd>E</kbd><span>Rotate view</span></div>
        </div>
        ${best ? `<div class="best-badge">Best: ${best.toLocaleString()}</div>` : ""}
        <div class="btn-col">
          <button class="btn btn-primary" data-action="play">▶ Raid!</button>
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
    toast("Cross every line — grab the flag, then run home! 🏃", "info", 2400);
  }

  _caught() {
    this.lives -= 1;
    this.audio.hit();
    this.burst(new THREE.Vector3(this.playerPos.x, 1, this.playerPos.z), 0xd43d2a, 18, 7, 0.6);
    this.hud({ lives: this.lives });
    if (this.lives <= 0) {
      this.playing = false;
      this.audio.explode();
      this.end();
      return;
    }
    toast("Tagged by a defender! Back to start…", "info", 1800);
    this.inv = 2;
    this._resetPlayer();
  }

  _raidComplete() {
    const gained = 120 + this.level * 30;
    this.score += gained;
    this.level += 1;
    this.audio.win();
    this.burst(new THREE.Vector3(this.playerPos.x, 1.2, this.playerPos.z), 0xffd166, 26, 9, 0.8);
    toast(`🎉 Raid complete! +${gained} · Raid ${this.level} — defenders are faster!`, "info", 2400);
    this._setupDefenders();
    this.inv = 1.4;
    this._resetPlayer();
    this.hud({ score: this.score, level: this.level, lives: this.lives });
  }

  update(dt, t) {
    // Flag waves in the breeze at all times.
    this.flag.rotation.y = Math.PI * 0.08 + Math.sin(t * 3.2) * 0.22;
    this.flagRing.scale.setScalar(1 + Math.sin(t * 5) * 0.08);
    this.endLineMat.emissiveIntensity = this.phase === "back" ? 1.4 + Math.sin(t * 8) * 0.5 : 0.7;

    if (!this.playing) {
      for (const d of this.defenders) this._animatePerson(d.person, 0, dt);
      this._animatePerson(this.player, 0, dt);
      this.orbitCamera(dt, new THREE.Vector3(0, 11, 25), new THREE.Vector3(0, 0, -2));
      return;
    }
    if (this.paused || this.over) return;

    this.time += dt;
    this.hud({ time: this.time, score: this.score, level: this.level, lives: this.lives });

    // ---- player movement ----
    let ix = 0;
    let iz = 0;
    if (this.input.isDown("left")) ix -= 1;
    if (this.input.isDown("right")) ix += 1;
    if (this.input.isDown("up")) iz -= 1;
    if (this.input.isDown("down")) iz += 1;
    const sw = this.input.swipe();
    if (sw === "left") this.playerPos.x -= 2.3;
    else if (sw === "right") this.playerPos.x += 2.3;
    else if (sw === "up") { this.playerPos.z -= 2.3; this.dashT = Math.max(this.dashT, 0.45); }
    else if (sw === "down") this.playerPos.z += 2.3;

    if (this.input.pressed("action") && this.dashCd <= 0 && (ix !== 0 || iz !== 0)) {
      this.dashT = 0.55;
      this.dashCd = 2.2;
      this.audio.whoosh();
      this.burst(new THREE.Vector3(this.playerPos.x, 0.4, this.playerPos.z), 0x0a8a4b, 10, 4, 0.4);
    }
    this.dashT = Math.max(0, this.dashT - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);

    // Touch/mouse drag-to-move (analog) when no keys are held.
    let analogMag = 1;
    if (ix === 0 && iz === 0) {
      const dv = this.input.dragVector();
      if (dv) { ix = dv.x; iz = dv.y; analogMag = dv.mag; }
    }
    const len = Math.hypot(ix, iz);
    const speed = 7.4 * (this.dashT > 0 ? 1.85 : 1) * (len >= 1 ? 1 : Math.max(0.35, analogMag));
    let movingSpeed = 0;
    if (len > 0) {
      const vx = (ix / len) * speed;
      const vz = (iz / len) * speed;
      this.playerPos.x += vx * dt;
      this.playerPos.z += vz * dt;
      movingSpeed = speed;
      const targetYaw = Math.atan2(ix, iz);
      this.player.group.rotation.y = angleLerp(this.player.group.rotation.y, targetYaw, dt, 14);
    }
    this.playerPos.x = clamp(this.playerPos.x, -X_LIMIT, X_LIMIT);
    this.playerPos.z = clamp(this.playerPos.z, Z_MIN, Z_MAX);
    this.player.group.position.set(this.playerPos.x, 0, this.playerPos.z);
    this._animatePerson(this.player, movingSpeed, dt);

    if (this.inv > 0) {
      this.inv -= dt;
      this.player.group.visible = Math.floor(t * 12) % 2 === 0;
    } else {
      this.player.group.visible = true;
    }

    // ---- defenders patrol their lines ----
    for (const d of this.defenders) {
      d.x += d.dir * d.speed * dt;
      if (d.x > d.range) { d.x = d.range; d.dir = -1; }
      else if (d.x < -d.range) { d.x = -d.range; d.dir = 1; }
      d.person.group.position.set(d.x, 0, d.z);
      const yaw = Math.atan2(this.playerPos.x - d.x, this.playerPos.z - d.z);
      d.person.group.rotation.y = angleLerp(d.person.group.rotation.y, yaw, dt, 6);
      this._animatePerson(d.person, d.speed, dt);
    }

    // ---- tagging ----
    if (this.inv <= 0) {
      for (const d of this.defenders) {
        const dx = this.playerPos.x - d.x;
        const dz = this.playerPos.z - d.z;
        if (dx * dx + dz * dz < 1.05) {
          this._caught();
          break;
        }
      }
    }
    if (!this.playing) return;

    // ---- raid objectives ----
    if (this.phase === "out" && this.playerPos.z <= -15.4) {
      this.phase = "back";
      this.score += 50;
      this.audio.powerup();
      this.flagRing.visible = true;
      this.burst(new THREE.Vector3(0, 1.4, FLAG_POS.z), 0xffd166, 22, 8, 0.8);
      toast("🚩 Flag captured! Sprint back home!", "info", 2200);
      this.hud({ score: this.score });
    } else if (this.phase === "back" && this.playerPos.z >= 15.6) {
      this._raidComplete();
    }

    // ---- camera: follow the raider, orbit-able ----
    const base = new THREE.Vector3(this.playerPos.x, 8.2, this.playerPos.z + 10.5);
    const target = new THREE.Vector3(this.playerPos.x, 0.8, this.playerPos.z - 3);
    this.orbitCamera(dt, base, target);
  }
}
