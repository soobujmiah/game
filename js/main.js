import { Engine } from "./core/engine.js";
import { Input } from "./core/input.js";
import { Audio } from "./core/audio.js";
import { Storage, ACHIEVEMENTS } from "./core/storage.js";
import { createHub } from "./hub.js";
import { GAMES, GAME_COUNT } from "./games/index.js";
import * as UI from "./core/ui.js";

const canvas = UI.el("gl");
const engine = new Engine(canvas);
Input.attach();

let hub = null;
let currentGame = null;
let currentDef = null;
let hubBuilt = false;

// ---- language (English / বাংলা) -------------------------------------------
const LANG = {
  en: {
    hero1: "Pick a game.", hero2: "Beat your best.",
    heroSub: "A 3D arcade that lives in your browser — no downloads, no accounts, just play.",
    statGames: "Games played", statScore: "Total score", statBest: "Best score",
    statCoins: "Coins banked", statTime: "Time in arcade",
    lineup: "The line-up", gamesWord: "games",
    foot1: "Built with Three.js · runs fully in your browser",
    foot2: "Progress saves on this device",
    loaderHint: "11 games · high scores · achievements",
    hudScore: "Score", hudLevel: "Level", hudLives: "Lives", hudTime: "Time",
    hudHint: "Drag / Q E to rotate view · Esc to pause",
    gameOver: "Game Over", score: "Score", best: "Best", coins: "Coins",
    levelReached: "Level reached", timeLabel: "Time",
    playAgain: "↻ Play Again", arcadeBtn: "🏠 Arcade",
    recordBadge: "🏆 New personal best!", unlocked: "Unlocked",
    bestWord: "Best", notPlayed: "Not played yet",
    settingsTitle: "⚙️ Settings", language: "Language",
    sound: "Sound effects", music: "Music", quality: "Graphics quality",
    qualityHigh: "High", qualityLow: "Low (better FPS)",
    sensitivity: "Touch sensitivity", resetAll: "Reset all progress",
    resetBtn: "Reset", resetConfirm: "Reset all scores, stats and achievements?",
    resetDone: "Progress reset", done: "Done",
    achievementsTitle: "🏆 Achievements", close: "Close",
  },
  bn: {
    hero1: "একটা গেম বেছে নাও।", hero2: "তোমার সেরাটা ভাঙো!",
    heroSub: "ব্রাউজারেই চলা 3D আর্কেড — ডাউনলোড নেই, অ্যাকাউন্ট নেই, শুধু খেলা!",
    statGames: "খেলা হয়েছে", statScore: "মোট স্কোর", statBest: "সেরা স্কোর",
    statCoins: "জমানো কয়েন", statTime: "আর্কেডে সময়",
    lineup: "গেমের লাইন-আপ", gamesWord: "গেম",
    foot1: "Three.js দিয়ে তৈরি · পুরোপুরি ব্রাউজারে চলে",
    foot2: "অগ্রগতি এই ডিভাইসেই সেভ থাকে",
    loaderHint: "১১ গেম · হাই স্কোর · অ্যাচিভমেন্ট",
    hudScore: "স্কোর", hudLevel: "লেভেল", hudLives: "লাইফ", hudTime: "সময়",
    hudHint: "ঘোরাতে ড্র্যাগ / Q E · পজ করতে Esc",
    gameOver: "খেলা শেষ", score: "স্কোর", best: "সেরা", coins: "কয়েন",
    levelReached: "পৌঁছানো লেভেল", timeLabel: "সময়",
    playAgain: "↻ আবার খেলো", arcadeBtn: "🏠 আর্কেড",
    recordBadge: "🏆 নতুন ব্যক্তিগত সেরা!", unlocked: "আনলক হয়েছে",
    bestWord: "সেরা", notPlayed: "এখনো খেলা হয়নি",
    settingsTitle: "⚙️ সেটিংস", language: "ভাষা",
    sound: "সাউন্ড ইফেক্ট", music: "মিউজিক", quality: "গ্রাফিক্স কোয়ালিটি",
    qualityHigh: "হাই", qualityLow: "লো (ভালো FPS)",
    sensitivity: "টাচ সেনসিটিভিটি", resetAll: "সব অগ্রগতি রিসেট",
    resetBtn: "রিসেট", resetConfirm: "সব স্কোর, স্ট্যাট আর অ্যাচিভমেন্ট রিসেট হবে?",
    resetDone: "অগ্রগতি রিসেট হয়েছে", done: "হয়ে গেছে",
    achievementsTitle: "🏆 অ্যাচিভমেন্ট", close: "বন্ধ করো",
  },
};

function curLang() {
  return Storage.settings.lang === "bn" ? "bn" : "en";
}
function t(key) {
  return LANG[curLang()]?.[key] ?? LANG.en[key] ?? key;
}
function applyLang() {
  const lang = curLang();
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const k = node.dataset.i18n;
    if (LANG[lang][k]) node.textContent = LANG[lang][k];
  });
  const btn = document.getElementById("btn-lang");
  if (btn) btn.textContent = lang === "bn" ? "EN" : "বাং";
}

// ---------------------------------------------------------------------------
// Hub
// ---------------------------------------------------------------------------
function buildHub() {
  hub = createHub(engine);
  engine.setScene(hub.scene, hub.camera);
  engine.start((dt, t) => hub.update(dt, t));
  hubBuilt = true;
}

function refreshHubStats() {
  const s = Storage.stats;
  UI.el("stat-games").textContent = s.gamesPlayed.toLocaleString();
  UI.el("stat-score").textContent = s.totalScore.toLocaleString();
  UI.el("stat-best").textContent = s.bestScore.toLocaleString();
  UI.el("stat-coins").textContent = s.coins.toLocaleString();
  UI.el("stat-time").textContent = `${Math.floor(s.playtime / 60)}m`;
  UI.el("game-count").textContent = GAME_COUNT;

  const grid = UI.el("game-grid");
  grid.innerHTML = "";
  for (const def of GAMES) {
    const best = Storage.getScore(def.meta.id);
    const card = document.createElement("button");
    card.className = "game-card";
    card.style.setProperty("--accent", def.meta.color);
    card.innerHTML = `
      <div class="game-card-glow"></div>
      <div class="game-card-icon">${def.meta.icon}</div>
      <div class="game-card-body">
        <div class="game-card-title">${def.meta.title}</div>
        <div class="game-card-tag">${def.meta.tagline}</div>
        <div class="game-card-meta">
          <span class="chip">${def.meta.genre}</span>
          <span class="chip chip-diff">${def.meta.difficulty}</span>
        </div>
        <div class="game-card-best">${best ? `${t("bestWord")} ${best.toLocaleString()}` : t("notPlayed")}</div>
      </div>
      <div class="game-card-play">▶</div>`;
    card.onclick = () => {
      Audio.init();
      Audio.click();
      launch(def);
    };
    card.onmouseenter = () => Audio.hover();
    grid.appendChild(card);
  }
}

// ---------------------------------------------------------------------------
// Game lifecycle
// ---------------------------------------------------------------------------
function launch(def) {
  if (currentGame) {
    currentGame.destroy();
    currentGame = null;
  }
  currentDef = def;
  UI.showScreen("game-screen");
  UI.setHudVisible(true);
  UI.clearOverlay();
  Input.clearQueues();

  const ctx = {
    engine,
    audio: Audio,
    input: Input,
    storage: Storage,
    settings: Storage.settings,
    setHud: (o) => UI.setHud(o),
    onGameOver: (score, meta) => handleGameOver(score, meta),
    onRestart: () => launch(currentDef),
    onExit: () => exitToHub(),
  };

  const game = new def(ctx);
  currentGame = game;
  UI.el("btn-orbit-auto")?.classList.remove("active");
  engine.setScene(game.scene, game.camera);
  engine.setPaused(false);
  engine.start((dt, t) => {
    game.update(dt, t);
    game.postUpdate?.(dt, t);
  });
  game.start();
  UI.toast(`${def.meta.icon} ${def.meta.title}`, "info", 1400);
}

function handleGameOver(score, meta = {}) {
  const def = currentDef;
  if (!def) return;
  const result = Storage.submitScore(def.meta.id, score);
  Storage.addCoins(meta.coins || 0);
  Storage.addPlaytime(meta.time || 0);
  const newAchievements = checkAchievements();

  const rows = [
    `<div class="score-row"><span>${t("score")}</span><b>${Math.floor(score).toLocaleString()}</b></div>`,
    `<div class="score-row"><span>${t("best")}</span><b>${Math.max(result.prev, Math.floor(score)).toLocaleString()}</b></div>`,
  ];
  if (meta.coins) rows.push(`<div class="score-row"><span>${t("coins")}</span><b>+${meta.coins}</b></div>`);
  if (meta.level) rows.push(`<div class="score-row"><span>${t("levelReached")}</span><b>${meta.level}</b></div>`);
  if (meta.time) rows.push(`<div class="score-row"><span>${t("timeLabel")}</span><b>${formatSecs(meta.time)}</b></div>`);

  currentGame.showOverlay(`
    <div class="panel">
      <div class="panel-eyebrow" style="color:${def.meta.color}">${t("gameOver")}</div>
      <h2 class="panel-title">${def.meta.icon} ${def.meta.title}</h2>
      ${result.isRecord ? `<div class="record-badge">${t("recordBadge")}</div>` : ""}
      <div class="score-rows">${rows.join("")}</div>
      ${newAchievements.length ? `<div class="ach-pop">${t("unlocked")}: ${newAchievements.map((a) => a.title).join(", ")}</div>` : ""}
      <div class="btn-col">
        <button class="btn btn-primary" data-action="again">${t("playAgain")}</button>
        <button class="btn btn-ghost" data-action="exit">${t("arcadeBtn")}</button>
      </div>
    </div>`);
  currentGame.bindOverlay({
    again: () => launch(currentDef),
    exit: () => exitToHub(),
  });
  if (result.isRecord) Audio.win();
  refreshHubStats();
}

function exitToHub() {
  if (currentGame) {
    currentGame.destroy();
    currentGame = null;
  }
  currentDef = null;
  engine.setPaused(false);
  UI.clearOverlay();
  UI.setHudVisible(false);
  UI.showScreen("hub");
  refreshHubStats();
  if (hubBuilt) {
    engine.setScene(hub.scene, hub.camera);
    engine.start((dt, t) => hub.update(dt, t));
  }
  Audio.click();
}

function formatSecs(s) {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------
function checkAchievements() {
  const unlocked = [];
  const grant = (id) => {
    if (Storage.unlock(id)) {
      const a = ACHIEVEMENTS.find((x) => x.id === id);
      if (a) unlocked.push(a);
    }
  };
  const st = Storage.stats;
  if (st.gamesPlayed >= 1) grant("first_game");
  if (st.bestScore >= 100) grant("score_100");
  if (st.bestScore >= 500) grant("score_500");
  if (st.bestScore >= 1000) grant("score_1000");
  if (st.gamesPlayed >= 10) grant("games_10");
  if (st.coins >= 250) grant("collector");
  const localGames = ["dariyabandha", "baghchal", "ludo"];
  if (localGames.some((id) => Storage.getScore(id) > 0)) grant("local_hero");
  const playedKinds = GAMES.filter((g) => Storage.getScore(g.meta.id) > 0).length;
  if (playedKinds >= 6) grant("variety");
  return unlocked;
}

// ---------------------------------------------------------------------------
// Pause
// ---------------------------------------------------------------------------
window.addEventListener("keydown", (e) => {
  if (e.code !== "Escape" && e.code !== "KeyP") return;
  if (UI.isModalOpen()) return;
  if (!currentGame) return;
  if (currentGame.over) return;
  if (currentGame.paused) currentGame.resumeGame();
  else currentGame.pause();
});

UI.el("btn-pause").onclick = () => {
  if (currentGame && !currentGame.over) {
    if (currentGame.paused) currentGame.resumeGame();
    else currentGame.pause();
  }
};

// Camera orbit buttons: hold ⟲/⟳ to rotate, 🔄 toggles auto-rotate.
function bindOrbitHold(id, dir) {
  const btn = UI.el(id);
  if (!btn) return;
  const start = (e) => {
    e.preventDefault();
    if (currentGame) currentGame.orbitHold = dir;
    Audio.click();
  };
  const end = () => {
    if (currentGame) currentGame.orbitHold = 0;
  };
  btn.addEventListener("pointerdown", start);
  btn.addEventListener("pointerup", end);
  btn.addEventListener("pointerleave", end);
  btn.addEventListener("pointercancel", end);
}
bindOrbitHold("btn-orbit-left", 1);
bindOrbitHold("btn-orbit-right", -1);
const orbitAutoBtn = UI.el("btn-orbit-auto");
if (orbitAutoBtn) {
  orbitAutoBtn.onclick = () => {
    if (!currentGame) return;
    currentGame.autoRotate = !currentGame.autoRotate;
    orbitAutoBtn.classList.toggle("active", currentGame.autoRotate);
    Audio.click();
  };
}
UI.el("btn-exit").onclick = () => exitToHub();

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
function openSettings() {
  Audio.click();
  const s = Storage.settings;
  UI.openModal({
    title: t("settingsTitle"),
    body: `
      <div class="setting-row"><label>${t("language")}</label>
        <select id="set-lang">
          <option value="en" ${curLang() === "en" ? "selected" : ""}>English</option>
          <option value="bn" ${curLang() === "bn" ? "selected" : ""}>বাংলা</option>
        </select>
      </div>
      <div class="setting-row"><label>${t("sound")}</label><input type="checkbox" id="set-sound" ${s.sound ? "checked" : ""}></div>
      <div class="setting-row"><label>${t("music")}</label><input type="checkbox" id="set-music" ${s.music ? "checked" : ""}></div>
      <div class="setting-row"><label>${t("quality")}</label>
        <select id="set-quality">
          <option value="high" ${s.quality === "high" ? "selected" : ""}>${t("qualityHigh")}</option>
          <option value="low" ${s.quality === "low" ? "selected" : ""}>${t("qualityLow")}</option>
        </select>
      </div>
      <div class="setting-row"><label>${t("sensitivity")}</label><input type="range" id="set-sens" min="0.5" max="2" step="0.1" value="${s.sensitivity}"><span id="set-sens-val">${s.sensitivity.toFixed(1)}</span></div>
      <div class="setting-row danger"><label>${t("resetAll")}</label><button class="btn btn-danger" id="set-reset">${t("resetBtn")}</button></div>
    `,
    actions: [{ label: t("done"), primary: true }],
  });

  UI.el("set-lang").onchange = (e) => {
    Storage.updateSettings({ lang: e.target.value });
    applyLang();
    refreshHubStats();
  };
  UI.el("set-sound").onchange = (e) => {
    Storage.updateSettings({ sound: e.target.checked });
    Audio.setSound(e.target.checked);
  };
  UI.el("set-music").onchange = (e) => {
    Storage.updateSettings({ music: e.target.checked });
    Audio.setMusic(e.target.checked);
  };
  UI.el("set-quality").onchange = (e) => {
    Storage.updateSettings({ quality: e.target.value });
    engine.setQuality(e.target.value);
  };
  UI.el("set-sens").oninput = (e) => {
    UI.el("set-sens-val").textContent = Number(e.target.value).toFixed(1);
    Storage.updateSettings({ sensitivity: Number(e.target.value) });
  };
  UI.el("set-reset").onclick = () => {
    if (confirm(t("resetConfirm"))) {
      Storage.resetAll();
      applySettings();
      UI.closeModal();
      refreshHubStats();
      UI.toast(t("resetDone"), "info");
    }
  };
}

function applySettings() {
  const s = Storage.settings;
  Audio.setSound(s.sound);
  Audio.setMusic(s.music);
  engine.setQuality(s.quality);
}

// ---------------------------------------------------------------------------
// Achievements modal
// ---------------------------------------------------------------------------
function openAchievements() {
  Audio.click();
  const unlocked = Storage.achievements;
  const html = `<div class="ach-list">` + ACHIEVEMENTS.map((a) => {
    const has = !!unlocked[a.id];
    return `<div class="ach-item ${has ? "unlocked" : ""}">
      <div class="ach-icon">${has ? "🏆" : "🔒"}</div>
      <div><div class="ach-title">${a.title}</div><div class="ach-desc">${a.desc}</div></div>
    </div>`;
  }).join("") + `</div>`;
  UI.openModal({ title: t("achievementsTitle"), body: html, actions: [{ label: t("close"), primary: true }] });
}

UI.el("btn-lang").onclick = () => {
  Storage.updateSettings({ lang: curLang() === "bn" ? "en" : "bn" });
  applyLang();
  refreshHubStats();
  Audio.click();
};
UI.el("btn-settings").onclick = openSettings;
UI.el("btn-achievements").onclick = openAchievements;

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function boot() {
  applySettings();
  applyLang();
  buildHub();
  refreshHubStats();

  const fill = UI.el("loader-fill");
  const text = UI.el("loader-text");
  const steps = ["Booting engine", "Building neon world", "Polishing pixels", "Ready"];
  let i = 0;
  const tick = () => {
    i++;
    fill.style.width = `${Math.min(100, (i / steps.length) * 100)}%`;
    text.textContent = steps[Math.min(i, steps.length - 1)];
    if (i < steps.length) setTimeout(tick, 220);
    else {
      UI.showScreen("hub");
      UI.el("loader").classList.add("done");
    }
  };
  tick();
}

// Initialise audio on the first user gesture (browser autoplay policy).
const initAudioOnce = () => {
  Audio.init();
  Audio.setSound(Storage.settings.sound);
  Audio.setMusic(Storage.settings.music);
  window.removeEventListener("pointerdown", initAudioOnce);
  window.removeEventListener("keydown", initAudioOnce);
};
window.addEventListener("pointerdown", initAudioOnce);
window.addEventListener("keydown", initAudioOnce);

boot();
