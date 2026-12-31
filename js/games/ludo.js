import * as THREE from "three";
import { GameBase } from "../core/gamebase.js";
import { rand, randInt, clamp, easeOutCubic } from "../core/utils.js";
import { toast } from "../core/ui.js";

// Ludo (লুডু) — two-player race against the computer on a 3D board.
// Red (you) starts bottom-left, Green (computer) opposite. Roll a six to
// bring a token out, race around the loop, capture rivals, and bring all
// four tokens home to the centre.

const CELL_TOP = 0.36;
const SAFE = new Set([0, 10, 20, 30]);
const TOKEN_OFF_X = [-0.17, 0.17, -0.17, 0.17];
const TOKEN_OFF_Z = [-0.17, -0.17, 0.17, 0.17];
const FINISH_OFF = [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]];

function buildTrack() {
  const cells = [];
  for (let z = 0; z <= 5; z++) cells.push({ x: -5, z });
  for (let x = -4; x <= 5; x++) cells.push({ x, z: 5 });
  for (let z = 4; z >= -5; z--) cells.push({ x: 5, z });
  for (let x = 4; x >= -5; x--) cells.push({ x, z: -5 });
  for (let z = -4; z <= -1; z++) cells.push({ x: -5, z });
  return cells; // 40 cells, index 0 = Red start (-5,0), index 20 = Green start (5,0)
}
const TRACK = buildTrack();
const HOME_LANE = {
  red: [-4, -3, -2, -1, 0].map((x) => ({ x, z: 0 })),
  green: [4, 3, 2, 1, 0].map((x) => ({ x, z: 0 })),
};
const YARD_CENTER = { red: new THREE.Vector3(-3.1, 0, 3.1), green: new THREE.Vector3(3.1, 0, -3.1) };
const BASE_SPOTS = [[-0.72, -0.72], [0.72, -0.72], [-0.72, 0.72], [0.72, 0.72]];

const DICE_ROT = {
  1: { x: 0, z: 0 },
  2: { x: -Math.PI / 2, z: 0 },
  3: { x: 0, z: Math.PI / 2 },
  4: { x: 0, z: -Math.PI / 2 },
  5: { x: Math.PI / 2, z: 0 },
  6: { x: Math.PI, z: 0 },
};

export default class Ludo3D extends GameBase {
  static meta = {
    id: "ludo",
    title: "Ludo 3D",
    tagline: "লুডু — roll the dice, race your tokens home first!",
    icon: "🎲",
    color: "#e63946",
    genre: "Bangladeshi",
    difficulty: "Medium",
    controls: "Space / click dice to roll · click glowing token or 1-4 to move",
    orbitDrag: true,
  };

  constructor(ctx) {
    super(ctx);
    this.scene.background = new THREE.Color(0x2b1d33);
    this.scene.fog = new THREE.Fog(0x2b1d33, 35, 95);
    this.addLights({ ambient: 0.6, dir: 1.35, dirPos: [10, 22, 10] });

    this._buildBoard();
    this._buildDice();
    this.raycaster = new THREE.Raycaster();
    this.anims = [];
    this.tokenGroup = new THREE.Group();
    this.scene.add(this.tokenGroup);
    this.resetGame();
    this.playing = false;
  }

  _cellWorld(cell) {
    return new THREE.Vector3(cell.x, CELL_TOP, cell.z);
  }

  _buildBoard() {
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(42, 40),
      new THREE.MeshStandardMaterial({ color: 0x23402e, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const platform = new THREE.Mesh(
      new THREE.BoxGeometry(13.4, 0.36, 13.4),
      new THREE.MeshStandardMaterial({ color: 0xf3e5c3, roughness: 0.6 })
    );
    platform.position.y = 0;
    platform.receiveShadow = true;
    platform.castShadow = true;
    this.scene.add(platform);
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(13.9, 0.16, 13.9),
      new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.75 })
    );
    trim.position.y = -0.16;
    this.scene.add(trim);

    const cellGeo = new THREE.BoxGeometry(0.92, 0.18, 0.92);
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    const safeMat = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffd166, emissiveIntensity: 0.35, roughness: 0.4 });
    const startMats = {
      0: new THREE.MeshStandardMaterial({ color: 0xe63946, emissive: 0xe63946, emissiveIntensity: 0.55, roughness: 0.4 }),
      20: new THREE.MeshStandardMaterial({ color: 0x1faa59, emissive: 0x1faa59, emissiveIntensity: 0.55, roughness: 0.4 }),
    };
    TRACK.forEach((cell, i) => {
      const m = new THREE.Mesh(cellGeo, startMats[i] || (SAFE.has(i) ? safeMat : whiteMat));
      m.position.set(cell.x, 0.27, cell.z);
      m.receiveShadow = true;
      this.scene.add(m);
    });

    // Home lanes
    for (const key of ["red", "green"]) {
      const mat = new THREE.MeshStandardMaterial({
        color: key === "red" ? 0xe63946 : 0x1faa59,
        emissive: key === "red" ? 0xe63946 : 0x1faa59,
        emissiveIntensity: 0.3,
        roughness: 0.45,
      });
      HOME_LANE[key].forEach((cell) => {
        const m = new THREE.Mesh(cellGeo, mat);
        m.position.set(cell.x, 0.27, cell.z);
        m.receiveShadow = true;
        this.scene.add(m);
      });
    }

    // Centre finish disc
    const centre = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.25, 0.2, 28),
      new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xff8a3d, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.4 })
    );
    centre.position.y = 0.28;
    centre.receiveShadow = true;
    this.scene.add(centre);

    // Home yards (opposite inner corners)
    for (const key of ["red", "green"]) {
      const c = YARD_CENTER[key];
      const yard = new THREE.Mesh(
        new THREE.CylinderGeometry(1.65, 1.75, 0.16, 28),
        new THREE.MeshStandardMaterial({ color: key === "red" ? 0xe63946 : 0x1faa59, emissive: key === "red" ? 0xe63946 : 0x1faa59, emissiveIntensity: 0.22, roughness: 0.5 })
      );
      yard.position.set(c.x, 0.26, c.z);
      yard.receiveShadow = true;
      this.scene.add(yard);
      const spotMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
      for (const [ox, oz] of BASE_SPOTS) {
        const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 18), spotMat);
        spot.position.set(c.x + ox, 0.36, c.z + oz);
        this.scene.add(spot);
      }
    }
  }

  _pipTexture(value) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#f8fafc";
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = "#94a3b8";
    g.lineWidth = 6;
    g.strokeRect(4, 4, 120, 120);
    const P = {
      1: [[0, 0]],
      2: [[-1, -1], [1, 1]],
      3: [[-1, -1], [0, 0], [1, 1]],
      4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
      5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
      6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
    }[value];
    g.fillStyle = value === 1 ? "#e63946" : "#1e293b";
    for (const [gx, gy] of P) {
      g.beginPath();
      g.arc(64 + gx * 32, 64 + gy * 32, 11, 0, Math.PI * 2);
      g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildDice() {
    const stand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.95, 0.55, 20),
      new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.7 })
    );
    stand.position.set(3.3, 0.45, 3.3);
    stand.castShadow = true;
    stand.receiveShadow = true;
    this.scene.add(stand);

    // Materials order [+x,-x,+y,-y,+z,-z] = [3,4,1,6,2,5] (opposites sum to 7)
    const mats = [3, 4, 1, 6, 2, 5].map(
      (v) => new THREE.MeshStandardMaterial({ map: this._pipTexture(v), roughness: 0.35 })
    );
    this.dice = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.92), mats);
    this.dice.position.set(3.3, 1.2, 3.3);
    this.dice.castShadow = true;
    this.scene.add(this.dice);
    this.diceBaseY = 1.2;
  }

  _makeToken(color) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.3 });
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.37, 0.14, 18), mat);
    base.position.y = 0.07;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 8, 22), white);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.15;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.36, 14), mat);
    stem.position.y = 0.32;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), mat);
    head.position.y = 0.6;
    g.add(base, ring, stem, head);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }

  // ---- positions -------------------------------------------------------------
  _posFor(player, tokenIndex, progress) {
    if (progress < 0) {
      const c = YARD_CENTER[player.key];
      const [ox, oz] = BASE_SPOTS[tokenIndex];
      return new THREE.Vector3(c.x + ox, CELL_TOP, c.z + oz);
    }
    if (progress < 40) {
      const cell = TRACK[(player.start + progress) % 40];
      return new THREE.Vector3(cell.x + TOKEN_OFF_X[tokenIndex], CELL_TOP, cell.z + TOKEN_OFF_Z[tokenIndex]);
    }
    if (progress < 45) {
      const cell = HOME_LANE[player.key][progress - 40];
      return new THREE.Vector3(cell.x + TOKEN_OFF_X[tokenIndex] * 0.6, CELL_TOP, cell.z + TOKEN_OFF_Z[tokenIndex] * 0.6);
    }
    const [ox, oz] = FINISH_OFF[tokenIndex];
    const sx = player.key === "red" ? -1 : 1;
    return new THREE.Vector3(sx * Math.abs(ox) * 0.9, CELL_TOP + 0.02, oz * 0.9);
  }

  _globalIdx(player, progress) {
    if (progress < 0 || progress >= 40) return -1;
    return (player.start + progress) % 40;
  }

  // ---- state -------------------------------------------------------------------
  resetGame() {
    for (const c of [...this.tokenGroup.children]) this.tokenGroup.remove(c);
    this.anims = [];
    this.players = [
      { key: "red", name: "You", color: 0xe63946, start: 0, isPlayer: true, tokens: [] },
      { key: "green", name: "Computer", color: 0x1faa59, start: 20, isPlayer: false, tokens: [] },
    ];
    for (const player of this.players) {
      for (let i = 0; i < 4; i++) {
        const group = this._makeToken(player.color);
        const token = { player, index: i, progress: -1, group };
        group.traverse((o) => { o.userData.token = token; });
        group.userData.token = token;
        group.position.copy(this._posFor(player, i, -1));
        this.tokenGroup.add(group);
        player.tokens.push(token);
      }
    }
    this.current = this.players[0];
    this.state = "idle"; // idle | awaitRoll | rolling | awaitMove | moving | over
    this.diceValue = 0;
    this.diceAnim = null;
    this.legal = [];
    this.pending = null;
    this.score = 0;
    this.time = 0;
    this.dice.rotation.set(0, 0.4, 0);
    this.hud({ showLives: false, showLevel: true, showTime: true, level: 0, score: 0 });
  }

  reset() {
    this.resetGame();
  }

  _schedule(fn, sec) {
    this.pending = { fn, t: sec };
  }

  _finishedCount(player) {
    return player.tokens.filter((t) => t.progress >= 45).length;
  }

  start() {
    super.start();
    const best = this.storage.getScore("ludo");
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">Bangladeshi Classic</div>
        <h2 class="panel-title">${this.constructor.meta.icon} Ludo 3D</h2>
        <p class="panel-sub">লুডু · You are <b style="color:#e63946">Red</b> against the computer's <b style="color:#1faa59">Green</b>. Roll a 6 to leave home, race around the board, capture rivals (★ squares are safe), and bring all 4 tokens to the centre. A 6, a capture, or a token home earns another turn!</p>
        <div class="controls-grid">
          <div><kbd>Space</kbd><span>Roll dice</span></div>
          <div><kbd>Click</kbd><span>Glowing token to move</span></div>
          <div><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><kbd>4</kbd><span>Quick move</span></div>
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
    this.resetGame();
    this.playing = true;
    this.audio.go();
    this._startTurn(this.players[0]);
    toast("Your turn — press Space or click the dice! 🎲", "info", 2600);
  }

  // ---- turn flow -------------------------------------------------------------------
  _startTurn(player) {
    this.current = player;
    this.diceValue = 0;
    this.legal = [];
    if (player.isPlayer) {
      this.state = "awaitRoll";
    } else {
      this.state = "aiWait";
      this._schedule(() => this._rollDice(), 0.85);
    }
  }

  _rollDice() {
    if (this.state === "over") return;
    this.state = "rolling";
    this.diceValue = randInt(1, 6);
    const base = DICE_ROT[this.diceValue];
    this.diceAnim = {
      t: 0,
      dur: 0.8,
      from: this.dice.rotation.clone(),
      to: new THREE.Euler(base.x + Math.PI * 4, randInt(0, 3) * (Math.PI / 2) + Math.PI * 4, base.z + Math.PI * 4),
    };
    this.audio.tick();
  }

  _destProgress(token, dice) {
    if (token.progress < 0) return dice === 6 ? 0 : -2;
    const dest = token.progress + dice;
    return dest <= 45 ? dest : -2;
  }

  _legalTokens(player, dice) {
    return player.tokens.filter((t) => this._destProgress(t, dice) >= 0);
  }

  _afterRoll() {
    const player = this.current;
    this.legal = this._legalTokens(player, this.diceValue);
    if (this.legal.length === 0) {
      this.audio.tick();
      const msg = player.isPlayer
        ? `Rolled ${this.diceValue} — no token can move!`
        : `Computer rolled ${this.diceValue} — no move.`;
      toast(msg, "info", 1600);
      this._schedule(() => this._endTurn(false), 1.0);
      this.state = "wait";
      return;
    }
    if (player.isPlayer) {
      this.state = "awaitMove";
      if (this.legal.length === 1) {
        // Auto-move a forced choice after a beat (click sooner to move now).
        const only = this.legal[0];
        this._schedule(() => {
          if (this.state === "awaitMove") this._moveToken(only);
        }, 0.9);
      }
    } else {
      this.state = "aiWait";
      this._schedule(() => {
        const token = this._chooseAiToken();
        if (token) this._moveToken(token);
        else this._endTurn(false);
      }, 0.65);
    }
  }

  _chooseAiToken() {
    let best = null;
    let bestScore = -Infinity;
    for (const token of this.legal) {
      const dest = this._destProgress(token, this.diceValue);
      const g = this._globalIdx(token.player, dest);
      let s = rand(0, 8);
      if (token.progress < 0) s += 60;
      if (dest >= 45) s += 90;
      else if (dest >= 40) s += 45;
      if (g >= 0 && SAFE.has(g)) s += 30;
      if (g >= 0 && !SAFE.has(g)) {
        for (const opp of this._opponent(token.player).tokens) {
          if (opp.progress >= 0 && opp.progress < 40 && this._globalIdx(opp.player, opp.progress) === g) s += 110;
        }
        // Don't park right behind an enemy token.
        for (const opp of this._opponent(token.player).tokens) {
          if (opp.progress < 0 || opp.progress >= 40) continue;
          const og = this._globalIdx(opp.player, opp.progress);
          const behind = (g - og + 40) % 40;
          if (behind >= 1 && behind <= 6) s -= 18;
        }
      }
      s += dest * 0.4;
      if (s > bestScore) { bestScore = s; best = token; }
    }
    return best;
  }

  _opponent(player) {
    return this.players.find((p) => p !== player);
  }

  _moveToken(token) {
    this.state = "moving";
    this.pending = null;
    const player = token.player;
    const dice = this.diceValue;
    if (player.isPlayer) {
      this.score += dice * 2;
      this.hud({ score: this.score });
    }

    if (token.progress < 0) {
      // Leave base onto the start square.
      token.progress = 0;
      const from = token.group.position.clone();
      const to = this._posFor(player, token.index, 0);
      this.anims.push({ group: token.group, from, to, t: 0, dur: 0.5, height: 1.1 });
      this.audio.bounce();
      this._schedule(() => this._afterMove(token, false), 0.55);
      return;
    }
    this._stepToken(token, dice);
  }

  _stepToken(token, remaining) {
    if (remaining <= 0) {
      this._afterMove(token, false);
      return;
    }
    token.progress += 1;
    const from = token.group.position.clone();
    // Snap the logical start of this hop to the exact cell position.
    from.copy(this._posFor(token.player, token.index, token.progress - 1));
    const to = this._posFor(token.player, token.index, token.progress);
    token.group.position.copy(from);
    this.anims.push({ group: token.group, from: from.clone(), to: to.clone(), t: 0, dur: 0.17, height: 0.45 });
    this.audio.tick();
    this._schedule(() => this._stepToken(token, remaining - 1), 0.19);
  }

  _afterMove(token, _already) {
    const player = token.player;
    let captured = false;
    let finishedToken = false;
    const g = this._globalIdx(player, token.progress);

    if (token.progress >= 45) {
      finishedToken = true;
      this.audio.powerup();
      const p = token.group.position;
      this.burst(new THREE.Vector3(p.x, p.y + 0.6, p.z), player.color, 20, 7, 0.8);
      this.hud({ level: this._finishedCount(this.players[0]) });
      if (player.isPlayer) {
        this.score += 50;
        this.hud({ score: this.score, level: this._finishedCount(player) });
      }
    } else if (g >= 0 && !SAFE.has(g)) {
      const opp = this._opponent(player);
      for (const t of opp.tokens) {
        if (t.progress >= 0 && t.progress < 40 && this._globalIdx(t.player, t.progress) === g) {
          t.progress = -1;
          captured = true;
          this.audio.hit();
          const at = t.group.position.clone();
          this.burst(new THREE.Vector3(at.x, at.y + 0.5, at.z), opp.color, 18, 7, 0.7);
          this.anims.push({
            group: t.group, from: at,
            to: this._posFor(t.player, t.index, -1),
            t: 0, dur: 0.65, height: 1.5,
          });
          if (player.isPlayer) {
            this.score += 25;
            this.hud({ score: this.score });
          }
        }
      }
    }

    if (this._finishedCount(player) >= 4) {
      this._finish(player.isPlayer);
      return;
    }

    const extra = this.diceValue === 6 || captured || finishedToken;
    if (extra) {
      if (captured) toast(player.isPlayer ? "Capture! Roll again 🎲" : "Computer captured — it rolls again!", "info", 1800);
      else if (this.diceValue === 6) toast(player.isPlayer ? "Six! Roll again 🎲" : "Computer rolled a six — again!", "info", 1500);
      this._schedule(() => this._startTurn(player), 0.7);
      this.state = "wait";
    } else {
      this._schedule(() => this._startTurn(this._opponent(player)), 0.45);
      this.state = "wait";
    }
  }

  _endTurn(_unused) {
    const next = this._opponent(this.current);
    this._startTurn(next);
  }

  _finish(playerWon) {
    this.state = "over";
    this.playing = false;
    if (playerWon) {
      this.score += 300;
      this.audio.win();
      this.burst(new THREE.Vector3(0, 1.2, 0), 0xffd166, 44, 12, 1.1);
      toast("🏆 All tokens home — you win Ludo!", "info", 2800);
    } else {
      this.audio.gameover();
      toast("Computer brought all its tokens home first!", "info", 2800);
    }
    this.hud({ score: this.score, level: this._finishedCount(this.players[0]) });
    this.later(() => this.end(), 1200);
  }

  // ---- input ---------------------------------------------------------------------
  _playerTokenAt(clientX, clientY) {
    const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.tokenGroup.children, true);
    if (!hits.length) return null;
    let o = hits[0].object;
    while (o && !o.userData.token) o = o.parent;
    return o ? o.userData.token : null;
  }

  update(dt, t) {
    this.orbitCamera(dt, new THREE.Vector3(0, 13, 13), new THREE.Vector3(0, 0, 0));

    // Scheduled turn-flow steps
    if (this.pending) {
      this.pending.t -= dt;
      if (this.pending.t <= 0) {
        const fn = this.pending.fn;
        this.pending = null;
        if (!this.over) fn();
      }
    }

    // Token hop animations
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt / a.dur;
      const k = clamp(a.t, 0, 1);
      const e = easeOutCubic(k);
      a.group.position.lerpVectors(a.from, a.to, e);
      a.group.position.y = a.from.y + (a.to.y - a.from.y) * e + Math.sin(k * Math.PI) * (a.height || 0.5);
      if (a.t >= 1) {
        a.group.position.copy(a.to);
        this.anims.splice(i, 1);
      }
    }

    // Dice animation / idle spin
    if (this.diceAnim) {
      const a = this.diceAnim;
      a.t += dt / a.dur;
      const k = clamp(a.t, 0, 1);
      const e = easeOutCubic(k);
      this.dice.rotation.set(
        a.from.x + (a.to.x - a.from.x) * e,
        a.from.y + (a.to.y - a.from.y) * e,
        a.from.z + (a.to.z - a.from.z) * e
      );
      this.dice.position.y = this.diceBaseY + Math.sin(k * Math.PI) * 1.1;
      if (a.t >= 1) {
        this.dice.rotation.copy(a.to);
        this.dice.position.y = this.diceBaseY;
        this.diceAnim = null;
        if (this.playing && !this.over) this._afterRoll();
      }
    } else if (this.state === "awaitRoll" && this.current?.isPlayer) {
      this.dice.rotation.y += dt * 1.4;
      this.dice.position.y = this.diceBaseY + Math.abs(Math.sin(t * 4)) * 0.18;
    } else {
      this.dice.position.y = this.diceBaseY;
    }

    // Highlight movable tokens for the player
    if (this.playing && this.state === "awaitMove" && this.current?.isPlayer) {
      for (const token of this.legal) {
        const base = this._posFor(token.player, token.index, token.progress);
        token.group.position.y = base.y + Math.abs(Math.sin(t * 7)) * 0.22;
      }
    }

    if (!this.playing || this.paused || this.over) return;
    this.time += dt;
    this.hud({ time: this.time });

    if (this.state === "awaitRoll" && this.current?.isPlayer) {
      const tap = this.input.tap();
      if (this.input.pressed("action") || tap) this._rollDice();
    } else if (this.state === "awaitMove" && this.current?.isPlayer) {
      for (let n = 1; n <= 4; n++) {
        if (this.input.pressed(`Digit${n}`)) {
          const token = this.legal.find((tk) => tk.index === n - 1);
          if (token) { this._moveToken(token); return; }
        }
      }
      const p = this.input.pointer() || this.input.tap();
      if (p) {
        const token = this._playerTokenAt(p.x, p.y);
        if (token && this.legal.includes(token)) this._moveToken(token);
      }
    }
  }
}
