// Persistent player data: settings, high scores, lifetime stats, achievements.
// Everything lives in a single localStorage key so it survives reloads.

const KEY = "neonarcade.v1";

const DEFAULTS = {
  settings: {
    sound: true,
    music: true,
    quality: "high", // "high" | "low"
    sensitivity: 1,
    lang: "en", // "en" | "bn"
  },
  stats: {
    gamesPlayed: 0,
    totalScore: 0,
    bestScore: 0,
    playtime: 0, // seconds
    coins: 0,
  },
  scores: {}, // gameId -> best score
  achievements: {}, // id -> true
};

function deepMerge(base, extra) {
  if (Array.isArray(base)) return extra ?? base;
  if (base && typeof base === "object" && extra && typeof extra === "object") {
    const out = { ...base };
    for (const k of Object.keys(extra)) out[k] = deepMerge(base[k], extra[k]);
    return out;
  }
  return extra !== undefined ? extra : base;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    return deepMerge(structuredClone(DEFAULTS), JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULTS);
  }
}

let state = load();

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable — ignore */
  }
}

export const Storage = {
  get settings() {
    return state.settings;
  },
  get stats() {
    return state.stats;
  },
  get achievements() {
    return state.achievements;
  },

  updateSettings(patch) {
    Object.assign(state.settings, patch);
    save();
  },

  getScore(gameId) {
    return state.scores[gameId] ?? 0;
  },

  // Returns true when this run set a new record.
  submitScore(gameId, score) {
    const prev = state.scores[gameId] ?? 0;
    const isRecord = score > prev;
    if (isRecord) state.scores[gameId] = Math.floor(score);
    state.stats.gamesPlayed += 1;
    state.stats.totalScore += Math.floor(score);
    state.stats.bestScore = Math.max(state.stats.bestScore, Math.floor(score));
    save();
    return { isRecord, prev };
  },

  addCoins(n) {
    state.stats.coins += n;
    save();
  },

  addPlaytime(seconds) {
    state.stats.playtime += seconds;
    save();
  },

  unlock(id) {
    if (state.achievements[id]) return false;
    state.achievements[id] = true;
    save();
    return true;
  },

  resetAll() {
    state = structuredClone(DEFAULTS);
    save();
  },
};

export const ACHIEVEMENTS = [
  { id: "first_game", title: "First Steps", desc: "Play your first game" },
  { id: "score_100", title: "Century", desc: "Score 100+ in any game" },
  { id: "score_500", title: "High Flyer", desc: "Score 500+ in any game" },
  { id: "score_1000", title: "Arcade Legend", desc: "Score 1000+ in any game" },
  { id: "games_10", title: "Regular", desc: "Play 10 games" },
  { id: "collector", title: "Collector", desc: "Bank 250 coins" },
  { id: "local_hero", title: "Local Hero", desc: "Play a Bangladeshi traditional game" },
  { id: "variety", title: "Variety Star", desc: "Play 6 different games" },
];
