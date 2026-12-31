import * as THREE from "three";
import { GameBase } from "../core/gamebase.js";
import { rand, randInt, clamp, damp, easeOutBack, makeGridTexture } from "../core/utils.js";

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export default class MindGrid extends GameBase {
  static meta = {
    id: "tictactoe",
    title: "Mind Grid",
    tagline: "Outsmart the machine in neon tic-tac-toe.",
    icon: "✖️",
    color: "#ff2d78",
    genre: "Strategy",
    difficulty: "Medium",
    controls: "Click / tap a cell to place X · drag/QE rotates view",
    orbitDrag: true,
  };

  constructor(ctx) {
    super(ctx);
    this.scene.background = new THREE.Color(0x070510);
    this.scene.fog = new THREE.Fog(0x070510, 22, 60);
    this.addLights({ ambient: 0.6, dir: 1.2, dirPos: [4, 12, 8] });

    const tex = makeGridTexture({ cells: 8, size: 512, line: "rgba(139,92,246,0.2)", bg: "rgba(8,6,18,1)" });
    tex.repeat.set(6, 6);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.3, emissive: 0x120a20, emissiveIntensity: 0.5 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.8;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Board
    this.boardGroup = new THREE.Group();
    this.scene.add(this.boardGroup);
    const cell = 1.7;
    const boardSize = cell * 3;
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(boardSize + 0.5, 0.25, boardSize + 0.5),
      new THREE.MeshStandardMaterial({ color: 0x141129, roughness: 0.5, metalness: 0.6 })
    );
    plate.position.y = -0.12;
    plate.receiveShadow = true;
    this.boardGroup.add(plate);

    const lineMat = new THREE.MeshStandardMaterial({ color: 0x8b5cf6, emissive: 0x8b5cf6, emissiveIntensity: 0.9, roughness: 0.3 });
    for (let i = 1; i < 3; i++) {
      const off = -boardSize / 2 + i * cell;
      const h = new THREE.Mesh(new THREE.BoxGeometry(boardSize, 0.06, 0.08), lineMat);
      h.position.set(0, 0.03, off);
      const v = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, boardSize), lineMat);
      v.position.set(off, 0.03, 0);
      this.boardGroup.add(h, v);
    }

    this.cellMeshes = [];
    const cellGeo = new THREE.BoxGeometry(cell * 0.82, 0.1, cell * 0.82);
    for (let i = 0; i < 9; i++) {
      const cellMat = new THREE.MeshStandardMaterial({ color: 0x1b1733, roughness: 0.5, metalness: 0.5, emissive: 0x8b5cf6, emissiveIntensity: 0 });
      const m = new THREE.Mesh(cellGeo, cellMat);
      const { x, z } = this._cellPos(i, cell);
      m.position.set(x, 0.06, z);
      this.boardGroup.add(m);
      this.cellMeshes.push(m);
    }

    this.xMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.4 });
    this.oMat = new THREE.MeshStandardMaterial({ color: 0xff2d78, emissive: 0xff2d78, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.4 });
    this.xGeo = [new THREE.BoxGeometry(1.0, 0.22, 0.2), new THREE.BoxGeometry(1.0, 0.22, 0.2)];
    this.oGeo = new THREE.TorusGeometry(0.5, 0.11, 12, 28);

    this.winLine = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.12, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffd166, emissiveIntensity: 1.4 })
    );
    this.winLine.visible = false;
    this.scene.add(this.winLine);

    this.pieces = [];
    this.raycaster = new THREE.Raycaster();
    this.camera.position.set(0, 6.2, 7.4);
    this.camera.lookAt(0, 0, 0);
    this.reset();
    this.playing = false;
  }

  _cellPos(i, cell = 1.7) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    return { x: (col - 1) * cell, z: (row - 1) * cell };
  }

  reset() {
    for (const p of this.pieces) this.scene.remove(p.group);
    this.pieces = [];
    this.board = Array(9).fill(0);
    this.score = 0;
    this.lives = 3;
    this.wins = 0;
    this.round = 0;
    this.turn = "player";
    this.lock = false;
    this.time = 0;
    this.winLine.visible = false;
    this.hud({ showLives: true, showLevel: false, showTime: false });
  }

  start() {
    super.start();
    const best = this.storage.getScore("tictactoe");
    this.showOverlay(`
      <div class="panel">
        <div class="panel-eyebrow" style="color:${this.constructor.meta.color}">${this.constructor.meta.genre}</div>
        <h2 class="panel-title">${this.constructor.meta.icon} ${this.constructor.meta.title}</h2>
        <p class="panel-sub">${this.constructor.meta.tagline}</p>
        <div class="controls-grid">
          <div><kbd>Click</kbd><span>Place X</span></div>
          <div><kbd>Win</kbd><span>+100 points</span></div>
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

  _makePiece(value, index) {
    const { x, z } = this._cellPos(index);
    const group = new THREE.Group();
    group.position.set(x, 0.2, z);
    if (value === 1) {
      const a = new THREE.Mesh(this.xGeo[0], this.xMat);
      a.rotation.y = Math.PI / 4;
      const b = new THREE.Mesh(this.xGeo[1], this.xMat);
      b.rotation.y = -Math.PI / 4;
      group.add(a, b);
      // Joint spheres at the crossing and bar ends for a chunkier 3D X.
      const jointGeo = new THREE.SphereGeometry(0.13, 12, 10);
      const center = new THREE.Mesh(jointGeo, this.xMat);
      group.add(center);
      for (const [jx, jz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) {
        const j = new THREE.Mesh(jointGeo, this.xMat);
        j.position.set(jx, 0, jz);
        j.scale.setScalar(0.8);
        group.add(j);
      }
    } else {
      const o = new THREE.Mesh(this.oGeo, this.oMat);
      o.rotation.x = Math.PI / 2;
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), this.oMat);
      core.scale.y = 0.55;
      group.add(o, core);
    }
    group.scale.setScalar(0.01);
    this.scene.add(group);
    this.pieces.push({ group, index, value, born: 0 });
    this.audio.bounce();
  }

  _winner(b) {
    for (const line of LINES) {
      const [a, c, d] = line;
      if (b[a] !== 0 && b[a] === b[c] && b[c] === b[d]) return { player: b[a], line };
    }
    return null;
  }

  _showWinLine(line, player) {
    const a = this._cellPos(line[0]);
    const c = this._cellPos(line[2]);
    const start = new THREE.Vector3(a.x, 0.22, a.z);
    const end = new THREE.Vector3(c.x, 0.22, c.z);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const len = start.distanceTo(end) * 0.92;
    this.winLine.position.copy(mid);
    this.winLine.scale.set(len, 1, 1);
    this.winLine.rotation.y = -Math.atan2(end.z - start.z, end.x - start.x);
    this.winLine.material.color.set(player === 1 ? 0x22d3ee : 0xff2d78);
    this.winLine.material.emissive.set(player === 1 ? 0x22d3ee : 0xff2d78);
    this.winLine.visible = true;
  }

  _minimax(b, isMax, depth) {
    const w = this._winner(b);
    if (w) return w.player === 2 ? 10 - depth : depth - 10;
    if (b.every((v) => v !== 0)) return 0;
    let best = isMax ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) {
      if (b[i] !== 0) continue;
      b[i] = isMax ? 2 : 1;
      const s = this._minimax(b, !isMax, depth + 1);
      b[i] = 0;
      best = isMax ? Math.max(best, s) : Math.min(best, s);
    }
    return best;
  }

  _aiMove() {
    const b = [...this.board];
    let bestScore = -Infinity;
    let bestMoves = [];
    for (let i = 0; i < 9; i++) {
      if (b[i] !== 0) continue;
      b[i] = 2;
      const s = this._minimax(b, false, 0);
      b[i] = 0;
      if (s > bestScore) {
        bestScore = s;
        bestMoves = [i];
      } else if (s === bestScore) bestMoves.push(i);
    }
    // Occasional blunder keeps the game winnable.
    if (Math.random() < 0.18) {
      const empties = this.board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
      return empties[Math.floor(Math.random() * empties.length)];
    }
    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }

  _place(index, value) {
    this.board[index] = value;
    this._makePiece(value, index);
  }

  _handleEnd() {
    const w = this._winner(this.board);
    if (w) {
      this._showWinLine(w.line, w.player);
      if (w.player === 1) {
        this.wins += 1;
        this.score += 100 + this.round * 10;
        this.audio.win();
      } else {
        this.lives -= 1;
        this.audio.gameover();
        this.hud({ lives: this.lives });
      }
      this.lock = true;
      this.later(() => {
        if (this.lives <= 0) {
          this.playing = false;
          this.end();
        } else {
          this._newRound();
        }
      }, 1700);
      return;
    }
    if (this.board.every((v) => v !== 0)) {
      this.audio.tick();
      this.lock = true;
      this.later(() => this._newRound(), 1200);
    }
  }

  _newRound() {
    for (const p of this.pieces) this.scene.remove(p.group);
    this.pieces = [];
    this.board = Array(9).fill(0);
    this.round += 1;
    this.turn = "player";
    this.lock = false;
    this.winLine.visible = false;
    this.hud({ score: this.score, lives: this.lives });
  }

  _onCell(index) {
    if (!this.playing || this.paused || this.over || this.lock) return;
    if (this.turn !== "player" || this.board[index] !== 0) return;
    this._place(index, 1);
    this.turn = "ai";
    this._handleEnd();
    if (this.playing && !this.lock) {
      this.lock = true;
      this.later(() => {
            if (!this.playing || this.over) return;
            const ai = this._aiMove();
            if (ai !== undefined && this.board[ai] === 0) this._place(ai, 2);
            this.turn = "player";
            this.lock = false;
            this._handleEnd();
          }, 620);
    }
  }

  update(dt, t) {
    this.orbitCamera(dt, new THREE.Vector3(0, 6.2, 7.4), new THREE.Vector3(0, 0, 0));
    for (const p of this.pieces) {
      if (p.born < 1) {
        p.born = Math.min(1, p.born + dt * 4);
        const s = easeOutBack(p.born);
        p.group.scale.setScalar(Math.max(0.01, s));
      }
    }
    // hover glow
    for (let i = 0; i < 9; i++) {
      const m = this.cellMeshes[i];
      const target = this.board[i] === 0 && this.turn === "player" && this.playing && !this.lock ? 0.3 : 0;
      m.material.emissiveIntensity = damp(m.material.emissiveIntensity, target, 8, dt);
    }
    if (this.winLine.visible) {
      this.winLine.material.emissiveIntensity = 1.1 + Math.sin(t * 6) * 0.5;
    }

    if (!this.playing) return;
    if (this.paused || this.over) return;
    this.time += dt;

    const p = this.input.pointer() || this.input.tap();
    if (p) {
      const ndc = new THREE.Vector2((p.x / window.innerWidth) * 2 - 1, -(p.y / window.innerHeight) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.cellMeshes, false);
      if (hits.length) {
        const idx = this.cellMeshes.indexOf(hits[0].object);
        if (idx >= 0) this._onCell(idx);
      }
    }
  }
}
