# Neon Arcade 🎮

A **3D mini-game arcade website** built with [Three.js](https://threejs.org/).
Each game runs fully in the browser — no backend, no accounts, no installs.
Everything (including the Three.js library) is self-contained in this repo,
so it deploys anywhere static files can be served.

**Live site:** after enabling Pages (see below) → <https://soobujmiah.github.io/game/>

## 🎲 Games

| Game | Genre | Description |
|---|---|---|
| **Neon Runner** 🏃 | Arcade | Endless 3-lane runner — jump, slide, dodge, collect coins |
| **Cube Snake** 🐍 | Arcade | The classic snake on a glowing 3D grid |
| **Flappy Cube** 🐤 | Arcade | Flap through neon pipe walls |
| **Stack Tower** 🗼 | Puzzle | Time your drops, build the tallest tower |
| **Star Blaster** 🚀 | Shooter | Space shooter — asteroids, drones, power-ups |
| **Block Breaker** 🧱 | Arcade | Breakout with power-ups and levels |
| **Memory Matrix** 🧠 | Puzzle | Flip-and-match pairs on growing boards |
| **Mind Grid** ✖️ | Strategy | Tic-tac-toe against a minimax AI |
| **Dariyabandha** 🇧🇩 | Bangladeshi | দাড়িয়াবান্দা — dash past line defenders, grab the flag, race home |
| **Bagh-Chal** 🐅 | Bangladeshi | বাঘ-ছাগল — tiger-and-goats strategy duel vs AI (play either side) |
| **Ludo 3D** 🎲 | Bangladeshi | লুডু — 3D dice and tokens against the computer |

Features: high scores + lifetime stats (localStorage), achievements, settings
(sound / music / graphics quality / touch sensitivity), synthesized sound
effects and music, keyboard + mouse + touch controls (including drag-to-move on touch screens), a বাংলা/
English interface toggle, and an orbitable
3D perspective in every game (drag, hold `Q`/`E`, or use the HUD ⟲/🔄/⟳
buttons). All models are articulated 3D (running characters, a bird with
flapping wing pivots, a detailed fighter ship...) with particle polish.

## 🚀 Deploy to GitHub Pages (GitHub Actions)

Deployment is automated by [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):
every push to `main` builds and publishes the site via GitHub Actions
(`actions/deploy-pages`). There is nothing to build — the repo root is the site.

One-time setup if Pages has never been enabled for this repo:

1. Repo **Settings → Pages**.
2. Under "Build and deployment → Source", choose **GitHub Actions**
   (the workflow's `configure-pages` step may also enable it automatically).
3. Merge/push to `main` (or run the workflow manually from the **Actions**
   tab → "Deploy to GitHub Pages" → **Run workflow**).
4. Wait ~1 minute, then visit `https://<username>.github.io/game/`.

Locally you can run it with any static server, e.g.:

```bash
python3 -m http.server 8000   # then open http://localhost:8000
# or: npx serve .
```

## ➕ Add a new game

1. Create `js/games/<your-game>.js` exporting a class that extends `GameBase`
   (copy one of the existing games as a template). Define `static meta`
   with `id`, `title`, `tagline`, `icon`, `color`, `genre`, `difficulty`,
   `controls`, and implement `start()` + `update(dt, t)`.
2. Register it in `js/games/index.js`.
3. It automatically appears in the hub with its own high score.

The shared engine lives in `js/core/` (`engine`, `input`, `audio`, `storage`,
`ui`, `gamebase`). Games receive a context object with `setHud`, `onGameOver`,
`onRestart`, `onExit`, plus access to the singletons — see `js/main.js`.

## 🛠 Tech

- Three.js 0.188.0 (vendored in `assets/`, no CDN)
- Vanilla ES modules + CSS — no build step
- Procedural WebAudio sound (no audio files)
- localStorage persistence (`neonarcade.v1`)
