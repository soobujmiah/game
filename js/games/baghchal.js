import * as THREE from "three";
import { GameBase } from "../core/gamebase.js";
import { rand, clamp, damp, easeOutCubic, easeOutBack } from "../core/utils.js";
import { toast } from "../core/ui.js";

// Bagh-Chal (বাঘ-ছাগল) — the traditional tiger-and-goats strategy game of
// Bangladesh and Nepal. Four tigers hunt twenty goats on a 5x5 lattice:
// goats win by surrounding the tigers, tigers win by capturing five goats.

const SP = 1.7; // spacing between points
const POINT_Y = 0.24;
const GOATS_TOTAL = 20;
const CAPTURE_TARGET = 5;
const idx = (x, y) => y * 5 + x;
const px = (i) => i % 5;
const py = (i) => Math.floor(i / 5);

export default class BaghChal extends GameBase {
  static meta = {
    id: "baghchal",
    title: "Bagh-Chal",
    tagline: "বাঘ-ছাগল — surround the tigers, or hunt the goats!",
    icon: "🐅",
    color: "#ff8a3d",
    genre: "Bangladeshi",
    difficulty: "Hard",
    controls: "Click a piece, then a glowing point · drag/QE rotates",
    orbitDrag: true,
  };

  constructor(ctx) {
    super(ctx);
    this.scene.background = new THREE.Color(0xf3cf9e);
    this.scene.fog = new THREE.Fog(0xf3cf9e, 35, 110);
    this.addLights({ ambient: 0.6, dir: 1.35, dirPos: [10, 20, 8] });

    this._buildAdjacency();
    this._buildBoard();
    this._buildHighlights();
    this.raycaster = new THREE.Raycaster();
    this.anims = [];
    this.pieceAt = Array(25).fill(null);
    this.playerSide = "goat";
    this.resetGame("goat");
    this.playing = false;
  }

  // ---- board topology ----------------------------------------------------
  _buildAdjacency() {
    this.neighbors = Array.from({ length: 25 }, () => []);
    const add = (a, b) => {
      if (!this.neighbors[a].includes(b)) this.neighbors[a].push(b);
      if (!this.neighbors[b].includes(a)) this.neighbors[b].push(a);
    };
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        if (x < 4) add(idx(x, y), idx(x + 1, y));
        if (y < 4) add(idx(x, y), idx(x, y + 1));
        if (x < 4 && y < 4) {
          add(idx(x, y), idx(x + 1, y + 1));
          add(idx(x + 1, y), idx(x, y + 1));
        }
      }
    }
  }

  _pointWorld(i) {
    return new THREE.Vector3((px(i) - 2) * SP, POINT_Y, (py(i) - 2) * SP);
  }

  // ---- scenery -------------------------------------------------------------
  _buildBoard() {
    // Ground + wooden platform
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(30, 40),
      new THREE.MeshStandardMaterial({ color: 0x7fae56, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(9.8, 0.45, 9.8),
      new THREE.MeshStandardMaterial({ color: 0xa9743f, roughness: 0.75, metalness: 0.05 })
    );
    platform.position.y = 0.02;
    platform.receiveShadow = true;
    platform.castShadow = true;
    this.scene.add(platform);
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(10.15, 0.18, 10.15),
      new THREE.MeshStandardMaterial({ color: 0x7c4f28, roughness: 0.8 })
    );
    trim.position.y = -0.12;
    this.scene.add(trim);

    // Lines between connected points
    const lineMat = new THREE.MeshStandardMaterial({ color: 0x4a2d17, roughness: 0.7 });
    const seen = new Set();
    for (let i = 0; i < 25; i++) {
      for (const j of this.neighbors[i]) {
        const key = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const a = this._pointWorld(i);
        const b = this._pointWorld(j);
        const len = a.distanceTo(b);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.1), lineMat);
        seg.position.copy(a).lerp(b, 0.5);
        seg.position.y = POINT_Y + 0.02;
        seg.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        seg.receiveShadow = true;
        this.scene.add(seg);
      }
    }

    // Point discs + invisible click targets
    const discGeo = new THREE.CylinderGeometry(0.17, 0.2, 0.09, 16);
    const discMat = new THREE.MeshStandardMaterial({ color: 0xe6d3ab, roughness: 0.55 });
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    this.hitMeshes = [];
    for (let i = 0; i < 25; i++) {
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.copy(this._pointWorld(i));
      disc.position.y = POINT_Y + 0.01;
      disc.receiveShadow = true;
      this.scene.add(disc);
      const hit = new THREE.Mesh(new THREE.SphereGeometry(0.66, 10, 8), hitMat);
      hit.position.copy(this._pointWorld(i));
      hit.position.y = POINT_Y + 0.35;
      hit.userData.idx = i;
      this.scene.add(hit);
      this.hitMeshes.push(hit);
    }

    // A few low-poly trees around the courtyard
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rand(-0.2, 0.2);
      const r = rand(11, 17);
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.26, 2, 8),
        new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.9 })
      );
      trunk.position.y = 1;
      trunk.castShadow = true;
      const top = new THREE.Mesh(
        new THREE.ConeGeometry(rand(1.2, 1.7), rand(2.2, 3), 10),
        new THREE.MeshStandardMaterial({ color: 0x2e7d46, roughness: 0.9 })
      );
      top.position.y = 3;
      top.castShadow = true;
      g.add(trunk, top);
      g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      this.scene.add(g);
    }
  }

  _buildHighlights() {
    const ringGeo = new THREE.TorusGeometry(0.4, 0.055, 10, 28);
    this.destRings = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(
        ringGeo,
        new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffd166, emissiveIntensity: 1.4, roughness: 0.3 })
      );
      m.rotation.x = Math.PI / 2;
      m.visible = false;
      this.scene.add(m);
      this.destRings.push(m);
    }
    this.selRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.06, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 1.6, roughness: 0.3 })
    );
    this.selRing.rotation.x = Math.PI / 2;
    this.selRing.visible = false;
    this.scene.add(this.selRing);
  }

  // ---- 3D pieces -------------------------------------------------------------
  _makeTiger() {
    const g = new THREE.Group();
    const orange = new THREE.MeshStandardMaterial({ color: 0xe8871e, roughness: 0.65 });
    const light = new THREE.MeshStandardMaterial({ color: 0xf7b955, roughness: 0.65 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.6 });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.44, 20, 16), orange);
    body.scale.set(1, 0.85, 1.3);
    body.position.y = 0.46;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.31, 20, 16), light);
    head.position.set(0, 0.66, 0.52);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.24), cream);
    muzzle.position.set(0, 0.56, 0.78);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), dark);
    nose.position.set(0, 0.62, 0.92);
    g.add(body, head, muzzle, nose);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 10), orange);
      ear.position.set(sx * 0.19, 0.92, 0.46);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), dark);
      eye.position.set(sx * 0.13, 0.72, 0.78);
      g.add(ear, eye);
    }
    // Back stripes
    for (let i = 0; i < 3; i++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.62 - i * 0.08, 0.05, 0.11), dark);
      stripe.position.set(0, 0.8 - i * 0.03, -0.28 + i * 0.26);
      stripe.rotation.x = -0.25 + i * 0.18;
      g.add(stripe);
    }
    // Tail with dark tip
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.75, 8), orange);
    tail.position.set(0, 0.62, -0.62);
    tail.rotation.x = 0.9;
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), dark);
    tailTip.position.set(0, 0.82, -0.9);
    g.add(tail, tailTip);
    for (const [lx, lz] of [[-0.24, 0.32], [0.24, 0.32], [-0.24, -0.34], [0.24, -0.34]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.34, 8), orange);
      leg.position.set(lx, 0.17, lz);
      g.add(leg);
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }

  _makeGoat() {
    const g = new THREE.Group();
    const wool = new THREE.MeshStandardMaterial({ color: 0xf6f1e7, roughness: 0.9 });
    const woolShade = new THREE.MeshStandardMaterial({ color: 0xe3dac6, roughness: 0.9 });
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.55 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.6 });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.37, 18, 14), wool);
    body.scale.set(1, 0.92, 1.25);
    body.position.y = 0.42;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.42), woolShade);
    head.position.set(0, 0.68, 0.46);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.2), wool);
    snout.position.set(0, 0.58, 0.72);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshStandardMaterial({ color: 0xe58aa5, roughness: 0.5 }));
    nose.position.set(0, 0.62, 0.83);
    g.add(body, head, snout, nose);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.12), woolShade);
      ear.position.set(sx * 0.24, 0.72, 0.44);
      ear.rotation.z = sx * 0.55;
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.32, 8), hornMat);
      horn.position.set(sx * 0.13, 0.9, 0.36);
      horn.rotation.x = -0.75;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), dark);
      eye.position.set(sx * 0.14, 0.76, 0.66);
      g.add(ear, horn, eye);
    }
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 8), woolShade);
    beard.rotation.x = Math.PI;
    beard.position.set(0, 0.44, 0.62);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 8), wool);
    tail.position.set(0, 0.6, -0.5);
    tail.rotation.x = -0.9;
    g.add(beard, tail);
    for (const [lx, lz] of [[-0.2, 0.26], [0.2, 0.26], [-0.2, -0.28], [0.2, -0.28]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.32, 8), woolShade);
      leg.position.set(lx, 0.16, lz);
      g.add(leg);
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }

  // ---- rules -----------------------------------------------------------------
  _tigerMoves(b) {
    const moves = [];
    for (let i = 0; i < 25; i++) {
      if (b[i] !== 1) continue;
      const x = px(i), y = py(i);
      for (const n of this.neighbors[i]) {
        if (b[n] === 0) moves.push({ from: i, to: n, capture: -1 });
        else if (b[n] === 2) {
          const lx = 2 * px(n) - x;
          const ly = 2 * py(n) - y;
          if (lx < 0 || lx > 4 || ly < 0 || ly > 4) continue;
          const land = idx(lx, ly);
          if (b[land] === 0 && this.neighbors[n].includes(land)) {
            moves.push({ from: i, to: land, capture: n });
          }
        }
      }
    }
    return moves;
  }

  _goatMoves(b) {
    const moves = [];
    for (let i = 0; i < 25; i++) {
      if (b[i] !== 2) continue;
      for (const n of this.neighbors[i]) {
        if (b[n] === 0) moves.push({ from: i, to: n, capture: -1 });
      }
    }
    return moves;
  }

  _evaluateGoat(b) {
    // Higher is better for the goats: fewer tiger captures available,
    // tighter tiger mobility, goats not dangling next to a hungry tiger.
    const tm = this._tigerMoves(b);
    const captures = tm.filter((m) => m.capture >= 0).length;
    let score = -captures * 150 - tm.length * 4;
    for (let i = 0; i < 25; i++) {
      if (b[i] !== 2) continue;
      for (const n of this.neighbors[i]) {
        if (b[n] === 1) {
          const lx = 2 * px(i) - px(n);
          const ly = 2 * py(i) - py(n);
          if (lx >= 0 && lx <= 4 && ly >= 0 && ly <= 4 && b[idx(lx, ly)] === 0) score -= 35;
        }
      }
      if (i === idx(2, 2)) score += 6;
    }
    return score;
  }

  // ---- state -------------------------------------------------------------------
  resetGame(side) {
    // Remove every piece ever created (including captured goats in the tray).
    for (const p of this._allPieces || []) this.scene.remove(p);
    this._allPieces = [];
    this.pieceAt = Array(25).fill(null);
    this.anims = [];
    this.cells = Array(25).fill(0);
    this.playerSide = side;
    this.turn = "goat";
    this.lock = false;
    this.selected = -1;
    this.selectedDests = [];
    this.goatsPlaced = 0;
    this.captured = 0;
    this.score = 0;
    this.time = 0;

    for (const corner of [idx(0, 0), idx(4, 0), idx(0, 4), idx(4, 4)]) {
      this.cells[corner] = 1;
      const t = this._makeTiger();
      t.position.copy(this._pointWorld(corner));
      t.rotation.y = Math.atan2(-t.position.x, -t.position.z);
      this.scene.add(t);
      this._allPieces.push(t);
      this.pieceAt[corner] = t;
    }
    this._clearHighlights();
    this.hud({ showLives: false, showLevel: true, showTime: true, level: 0, score: 0 });
  }

  reset() {
    this.resetGame(this.playerSide || "goat");
  }

  start() {
    super.start();
    const best = this.storage.getScore("baghchal");
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">Bangladeshi Traditional Game</div>
        <h2 class="panel-title">${this.constructor.meta.icon} Bagh-Chal</h2>
        <p class="panel-sub">বাঘ-ছাগল · Four tigers hunt twenty goats. <b>Goats</b> win by surrounding every tiger; <b>tigers</b> win by capturing 5 goats. Tigers jump over a goat into the empty point beyond to capture it.</p>
        <div class="controls-grid">
          <div><kbd>Click</kbd><span>Place / select a piece</span></div>
          <div><kbd>Click</kbd><span>Move to a glowing point</span></div>
          <div><kbd>Drag</kbd><kbd>Q</kbd><kbd>E</kbd><span>Rotate view</span></div>
        </div>
        ${best ? `<div class="best-badge">Best: ${best.toLocaleString()}</div>` : ""}
        <div class="btn-col">
          <button class="btn btn-primary" data-action="play-goat">🐐 Play as Goats</button>
          <button class="btn btn-ghost" data-action="play-tiger">🐅 Play as Tigers</button>
          <button class="btn btn-ghost" data-action="exit">← Arcade</button>
        </div>
      </div>`);
    this.bindOverlay({
      "play-goat": () => this.begin("goat"),
      "play-tiger": () => this.begin("tiger"),
      exit: () => this.exit(),
    });
  }

  begin(side) {
    this.hideOverlay();
    this.input.clearQueues();
    this.resetGame(side);
    this.playing = true;
    this.audio.go();
    if (side === "goat") toast("Place your goats one by one — block every tiger! 🐐", "info", 2600);
    else toast("Hunt the goats 🐅 — jump over one into an empty point to capture it!", "info", 2600);
    if (side === "tiger") this._beginTurn(); // AI goats move first
  }

  // ---- actions -------------------------------------------------------------------
  _trayPos() {
    const n = this.captured - 1;
    return new THREE.Vector3(6.1 + (n % 2) * 1.05, 0.02, -3 + Math.floor(n / 2) * 1.05);
  }

  _applyGoatPlace(at) {
    this.cells[at] = 2;
    this.goatsPlaced += 1;
    const g = this._makeGoat();
    const w = this._pointWorld(at);
    g.position.copy(w);
    g.rotation.y = Math.atan2(-w.x, -w.z);
    g.scale.setScalar(0.01);
    this.scene.add(g);
    this._allPieces.push(g);
    this.pieceAt[at] = g;
    this.anims.push({ kind: "pop", group: g, t: 0, dur: 0.4 });
    this.audio.bounce();
    if (this.playerSide === "goat" && this.turn === "goat") {
      this.score += 5;
      this.hud({ score: this.score });
    }
  }

  _applyMove(move, sideValue) {
    const piece = this.pieceAt[move.from];
    this.cells[move.from] = 0;
    this.cells[move.to] = sideValue;
    this.pieceAt[move.from] = null;
    this.pieceAt[move.to] = piece;

    const fromW = this._pointWorld(move.from);
    const toW = this._pointWorld(move.to);
    piece.rotation.y = Math.atan2(toW.x - fromW.x, toW.z - fromW.z);
    this.anims.push({ kind: "move", group: piece, from: fromW.clone(), to: toW.clone(), t: 0, dur: 0.45 });
    this.audio.whoosh();

    if (move.capture >= 0) {
      const goat = this.pieceAt[move.capture];
      this.cells[move.capture] = 0;
      this.pieceAt[move.capture] = null;
      this.captured += 1;
      this.audio.hit();
      const capW = this._pointWorld(move.capture);
      this.burst(new THREE.Vector3(capW.x, capW.y + 0.5, capW.z), 0xff8a3d, 16, 6, 0.6);
      this.anims.push({
        kind: "move", group: goat,
        from: capW.clone(), to: this._trayPos(),
        t: 0, dur: 0.7, shrink: true,
      });
      this.hud({ level: this.captured });
      if (this.playerSide === "tiger" && this.turn === "tiger") {
        this.score += 40;
        this.hud({ score: this.score });
      }
    }
    this.hud({ level: this.captured, score: this.score });
  }

  _afterPlayerAction() {
    this.lock = true;
    this._clearHighlights();
    this.later(() => {
      if (this.over || !this.playing) return;
      this.turn = this.turn === "goat" ? "tiger" : "goat";
      this._beginTurn();
    }, 560);
  }

  _beginTurn() {
    if (this._checkEnd()) return;
    if (this.turn !== this.playerSide) {
      this.lock = true;
      this.later(() => {
        if (this.over || !this.playing) return;
        this._aiAction();
        this.later(() => {
          if (this.over || !this.playing) return;
          this.turn = this.turn === "goat" ? "tiger" : "goat";
          this._beginTurn();
        }, 560);
      }, 620);
    } else {
      this.lock = false;
    }
  }

  _checkEnd() {
    let winner = null;
    if (this.captured >= CAPTURE_TARGET) winner = "tiger";
    else if (this._tigerMoves(this.cells).length === 0) winner = "goat";
    else if (this.goatsPlaced >= GOATS_TOTAL && this._goatMoves(this.cells).length === 0) winner = "tiger";
    if (!winner) return false;
    this._finish(winner === this.playerSide);
    return true;
  }

  _finish(playerWon) {
    this.lock = true;
    this.playing = false;
    this._clearHighlights();
    if (playerWon) {
      this.score += 300;
      this.audio.win();
      this.burst(new THREE.Vector3(0, 1.4, 0), 0xffd166, 40, 11, 1);
      toast("🏆 You win!", "info", 2600);
    } else {
      this.audio.gameover();
      toast("The other side wins — rematch in the arcade!", "info", 2600);
    }
    this.hud({ score: this.score, level: this.captured });
    this.later(() => this.end(), 1100);
  }

  _aiAction() {
    if (this.turn === "goat") {
      if (this.goatsPlaced < GOATS_TOTAL) {
        let best = -Infinity;
        let bestIdx = -1;
        for (let i = 0; i < 25; i++) {
          if (this.cells[i] !== 0) continue;
          this.cells[i] = 2;
          const s = this._evaluateGoat(this.cells) + rand(0, 6);
          this.cells[i] = 0;
          if (s > best) { best = s; bestIdx = i; }
        }
        if (bestIdx >= 0) this._applyGoatPlace(bestIdx);
      } else {
        const moves = this._goatMoves(this.cells);
        if (!moves.length) return;
        let best = -Infinity;
        let bestMove = moves[0];
        for (const m of moves) {
          this.cells[m.from] = 0;
          this.cells[m.to] = 2;
          const s = this._evaluateGoat(this.cells) + rand(0, 6);
          this.cells[m.from] = 2;
          this.cells[m.to] = 0;
          if (s > best) { best = s; bestMove = m; }
        }
        this._applyMove(bestMove, 2);
      }
    } else {
      const moves = this._tigerMoves(this.cells);
      if (!moves.length) return;
      let best = -Infinity;
      let bestMove = moves[0];
      for (const m of moves) {
        this.cells[m.from] = 0;
        this.cells[m.to] = 1;
        if (m.capture >= 0) this.cells[m.capture] = 0;
        const s =
          (m.capture >= 0 ? 1000 : 0) +
          this._tigerMoves(this.cells).filter((x) => x.capture >= 0).length * 25 +
          this._tigerMoves(this.cells).length * 2 -
          this._evaluateGoat(this.cells) * 0.4 +
          rand(0, 8);
        this.cells[m.from] = 1;
        this.cells[m.to] = 0;
        if (m.capture >= 0) this.cells[m.capture] = 2;
        if (s > best) { best = s; bestMove = m; }
      }
      this._applyMove(bestMove, 1);
    }
  }

  // ---- player input ----------------------------------------------------------------
  _showHighlights(dests) {
    this._clearHighlights();
    dests.forEach((d, i) => {
      if (i >= this.destRings.length) return;
      const ring = this.destRings[i];
      const w = this._pointWorld(d.to);
      const isCap = d.capture >= 0;
      ring.material.color.set(isCap ? 0xff2d78 : 0xffd166);
      ring.material.emissive.set(isCap ? 0xff2d78 : 0xffd166);
      ring.position.set(w.x, POINT_Y + 0.32, w.z);
      ring.visible = true;
    });
  }

  _clearHighlights() {
    for (const r of this.destRings || []) r.visible = false;
    if (this.selRing) this.selRing.visible = false;
    this.selected = -1;
    this.selectedDests = [];
  }

  _onPoint(idxHit) {
    if (!this.playing || this.paused || this.over || this.lock) return;
    if (this.turn !== this.playerSide) return;

    // Placement phase for goats.
    if (this.playerSide === "goat" && this.goatsPlaced < GOATS_TOTAL) {
      if (this.cells[idxHit] === 0) {
        this._applyGoatPlace(idxHit);
        this._afterPlayerAction();
      }
      return;
    }

    // Clicking a highlighted destination moves the selected piece.
    if (this.selected >= 0) {
      const move = this.selectedDests.find((d) => d.to === idxHit);
      if (move) {
        const value = this.playerSide === "tiger" ? 1 : 2;
        this._applyMove(move, value);
        this._afterPlayerAction();
        return;
      }
    }

    // Select own piece.
    const mine = this.playerSide === "tiger" ? 1 : 2;
    if (this.cells[idxHit] === mine) {
      this.selected = idxHit;
      const all = this.playerSide === "tiger" ? this._tigerMoves(this.cells) : this._goatMoves(this.cells);
      this.selectedDests = all.filter((m) => m.from === idxHit);
      const w = this._pointWorld(idxHit);
      this.selRing.position.set(w.x, POINT_Y + 0.3, w.z);
      this.selRing.visible = true;
      this._showHighlights(this.selectedDests);
      this.audio.tick();
    } else {
      this._clearHighlights();
    }
  }

  // ---- frame ---------------------------------------------------------------------
  update(dt, t) {
    this.orbitCamera(dt, new THREE.Vector3(0, 8.5, 10.5), new THREE.Vector3(0, 0, 0));

    // Piece animations
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt / a.dur;
      const k = clamp(a.t, 0, 1);
      if (a.kind === "pop") {
        a.group.scale.setScalar(Math.max(0.01, easeOutBack(k)));
      } else {
        const e = easeOutCubic(k);
        a.group.position.lerpVectors(a.from, a.to, e);
        a.group.position.y = a.from.y + (a.to.y - a.from.y) * e + Math.sin(k * Math.PI) * 0.85;
        if (a.shrink) a.group.scale.setScalar(1 - k * 0.35);
      }
      if (a.t >= 1) {
        if (a.kind === "move") a.group.position.copy(a.to);
        if (a.kind === "pop") a.group.scale.setScalar(1);
        this.anims.splice(i, 1);
      }
    }

    // Selected piece bounce + ring pulse
    if (this.selected >= 0 && this.pieceAt[this.selected]) {
      const g = this.pieceAt[this.selected];
      if (!this.anims.some((a) => a.group === g)) {
        g.position.y = POINT_Y + Math.abs(Math.sin(t * 6)) * 0.14;
      }
      this.selRing.scale.setScalar(1 + Math.sin(t * 6) * 0.08);
    }
    for (const r of this.destRings) {
      if (r.visible) r.scale.setScalar(1 + Math.sin(t * 5) * 0.12);
    }

    if (!this.playing || this.paused || this.over) return;
    this.time += dt;
    this.hud({ time: this.time });

    const p = this.input.pointer() || this.input.tap();
    if (p) {
      const ndc = new THREE.Vector2((p.x / window.innerWidth) * 2 - 1, -(p.y / window.innerHeight) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
      if (hits.length) this._onPoint(hits[0].object.userData.idx);
    }
  }
}
