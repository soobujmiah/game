import * as THREE from "three";
import { GameBase } from "../core/gamebase.js";
import { rand, randInt, clamp, lerp, damp, easeOutBack, makeGlowTexture } from "../core/utils.js";

const EMOJI = ["🍕", "🚀", "🎲", "🐉", "🌟", "🍩", "🎧", "⚡", "🍀", "🎯", "🦄", "🍉", "👾", "🌈", "🔥", "💎", "🎲", "🧩"];
const SIZES = [
  { cols: 4, rows: 3 },
  { cols: 4, rows: 4 },
  { cols: 5, rows: 4 },
  { cols: 6, rows: 4 },
  { cols: 6, rows: 5 },
  { cols: 6, rows: 6 },
];

export default class MemoryMatrix extends GameBase {
  static meta = {
    id: "memory",
    title: "Memory Matrix",
    tagline: "Flip the tiles, match the pairs, train your brain.",
    icon: "🧠",
    color: "#34d399",
    genre: "Puzzle",
    difficulty: "Easy",
    controls: "Click / tap tiles to flip · drag/QE rotates view",
    orbitDrag: true,
  };

  constructor(ctx) {
    super(ctx);
    this.scene.background = new THREE.Color(0x04080f);
    this.scene.fog = new THREE.Fog(0x04080f, 20, 60);
    this.addLights({ ambient: 0.7, dir: 1.1, dirPos: [4, 10, 12] });

    // Backing panel
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 12),
      new THREE.MeshStandardMaterial({ color: 0x0a1420, roughness: 0.7, metalness: 0.4 })
    );
    panel.position.z = -0.6;
    this.scene.add(panel);

    this.cardGroup = new THREE.Group();
    this.scene.add(this.cardGroup);
    this.raycaster = new THREE.Raycaster();

    this.camera.position.set(0, 0.5, 10.5);
    this.camera.lookAt(0, 0, 0);
    this.reset();
    this.playing = false;
  }

  _emojiTexture(emoji) {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#101a2e";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(52,211,153,0.5)";
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 236, 236);
    ctx.font = "150px serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emoji, 128, 140);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _backTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#0b1226";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(139,92,246,0.55)";
    ctx.lineWidth = 6;
    for (let i = 0; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(34,211,238,0.8)";
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 240, 240);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  reset() {
    this.score = 0;
    this.level = 1;
    this.time = 0;
    this.totalPairs = 0;
    this.hud({ showLives: false, showLevel: true, showTime: true });
    this._buildLevel();
  }

  _buildLevel() {
    for (const c of [...this.cardGroup.children]) this.cardGroup.remove(c);
    this.cards = [];
    this.first = null;
    this.lock = false;
    this.moves = 0;
    this.pairsLeft = 0;

    const size = SIZES[Math.min(this.level - 1, SIZES.length - 1)];
    const pairs = (size.cols * size.rows) / 2;
    this.pairsLeft = pairs;
    this.maxMoves = pairs * 3;

    const symbols = [...EMOJI].sort(() => Math.random() - 0.5).slice(0, pairs);
    const deck = [...symbols, ...symbols].sort(() => Math.random() - 0.5);

    const backTex = this._backTexture();
    const spacing = 1.55;
    const w = size.cols * spacing;
    const h = size.rows * spacing;
    const geo = new THREE.BoxGeometry(1.3, 1.3, 0.16);

    deck.forEach((sym, i) => {
      const col = i % size.cols;
      const row = Math.floor(i / size.cols);
      const front = new THREE.MeshStandardMaterial({ map: this._emojiTexture(sym), roughness: 0.4, metalness: 0.2, emissive: 0x223344, emissiveIntensity: 0.3 });
      const back = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.5, metalness: 0.3 });
      const side = new THREE.MeshStandardMaterial({ color: 0x16233d, roughness: 0.5 });
      const mats = [side, side, side, side, front, back];
      const m = new THREE.Mesh(geo, mats);
      m.position.set(col * spacing - w / 2 + spacing / 2, h / 2 - row * spacing - spacing / 2, 0);
      m.rotation.y = Math.PI; // face down
      this.cardGroup.add(m);
      this.cards.push({
        mesh: m,
        symbol: sym,
        faceUp: false,
        matched: false,
        targetRot: Math.PI,
        pop: 0,
        phase: i * 0.7,
      });
    });

    this.hud({ level: this.level, score: this.score, time: this.time });
  }

  start() {
    super.start();
    const best = this.storage.getScore("memory");
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">${this.constructor.meta.genre}</div>
        <h2 class="panel-title">${this.constructor.meta.icon} ${this.constructor.meta.title}</h2>
        <p class="panel-sub">${this.constructor.meta.tagline}</p>
        <div class="controls-grid">
          <div><kbd>Click</kbd><span>Flip a tile</span></div>
          <div><kbd>Match</kbd><span>Clear the board</span></div>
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

  _flip(card, up) {
    card.faceUp = up;
    card.targetRot = up ? 0 : Math.PI;
    this.audio.flip();
  }

  _onCardClick(card) {
    if (!this.playing || this.paused || this.over) return;
    if (card.matched || card.faceUp || this.lock) return;
    this._flip(card, true);

    if (!this.first) {
      this.first = card;
      return;
    }
    this.moves += 1;
    const a = this.first;
    const b = card;
    this.first = null;

    if (a.symbol === b.symbol) {
      a.matched = true;
      b.matched = true;
      a.pop = 1;
      b.pop = 1;
      this.pairsLeft -= 1;
      this.totalPairs += 1;
      const gained = 100 + this.level * 10;
      this.score += gained;
      this.audio.match();
      this.burst(b.mesh.position, 0x34d399, 12, 5, 0.6);
      this.hud({ score: this.score });
      if (this.pairsLeft <= 0) this._levelComplete();
    } else {
      this.lock = true;
      this.audio.tick();
      this.later(() => {
        this._flip(a, false);
        this._flip(b, false);
        this.lock = false;
        if (this.moves >= this.maxMoves && this.pairsLeft > 0) {
          this.playing = false;
          this.audio.gameover();
          this.end();
        }
      }, 720);
    }
  }

  _levelComplete() {
    const bonus = Math.max(0, this.maxMoves - this.moves) * 20 + 50;
    this.score += bonus;
    this.audio.win();
    this.level += 1;
    this.hud({ score: this.score, level: this.level });
    this.showOverlay(`
      <div class="panel panel-small">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">Level complete</div>
        <h2 class="panel-title">✨ Board cleared!</h2>
        <p class="panel-sub">Move bonus +${bonus} · Next board: ${SIZES[Math.min(this.level - 1, SIZES.length - 1)].cols}×${SIZES[Math.min(this.level - 1, SIZES.length - 1)].rows}</p>
        <div class="btn-col">
          <button class="btn btn-primary" data-action="next">▶ Next Level</button>
        </div>
      </div>`);
    this.bindOverlay({ next: () => { this.hideOverlay(); this._buildLevel(); } });
  }

  update(dt, t) {
    this.orbitCamera(dt, new THREE.Vector3(0, 0.5, 10.5), new THREE.Vector3(0, 0, 0));
    // Card animations — gentle idle float, matched cards hover a touch higher.
    for (const c of this.cards) {
      c.mesh.rotation.y = damp(c.mesh.rotation.y, c.targetRot, 14, dt);
      c.mesh.position.z = (c.matched ? 0.18 : 0.05) + Math.sin(t * 2 + c.phase) * 0.035;
      if (c.pop > 0) {
        c.pop = Math.max(0, c.pop - dt * 2.2);
        const s = 1 + easeOutBack(c.pop) * 0.25;
        c.mesh.scale.set(s, s, s);
        c.mesh.material[4].emissiveIntensity = 0.3 + c.pop * 1.2;
      }
    }

    if (!this.playing) return;
    if (this.paused || this.over) return;

    this.time += dt;
    this.hud({ time: this.time });

    const p = this.input.pointer() || this.input.tap();
    if (p) {
      const ndc = new THREE.Vector2((p.x / window.innerWidth) * 2 - 1, -(p.y / window.innerHeight) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.cardGroup.children, false);
      if (hits.length) {
        const card = this.cards.find((c) => c.mesh === hits[0].object);
        if (card) this._onCardClick(card);
      }
    }
  }
}
