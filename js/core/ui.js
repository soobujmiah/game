// Thin DOM layer: screens, modal, toasts, HUD and the in-game overlay.
export const el = (id) => document.getElementById(id);

export function showScreen(name) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  const target = el(name);
  if (target) target.classList.add("active");
  document.body.dataset.screen = name;
}

export function setHud({ score, level, lives, time, showLevel = true, showLives = true, showTime = true } = {}) {
  if (score !== undefined) el("hud-score").textContent = Math.floor(score).toLocaleString("en-US");
  if (level !== undefined) el("hud-level").textContent = level;
  if (lives !== undefined) el("hud-lives").textContent = lives;
  if (time !== undefined) {
    const s = Math.max(0, Math.floor(time));
    el("hud-time").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
  el("hud-level-wrap").style.display = showLevel ? "" : "none";
  el("hud-lives-wrap").style.display = showLives ? "" : "none";
  el("hud-time-wrap").style.display = showTime ? "" : "none";
}

export function setHudVisible(v) {
  el("hud").classList.toggle("hidden", !v);
}

export function overlay(html) {
  const o = el("game-overlay");
  o.innerHTML = html || "";
  o.classList.toggle("visible", !!html);
  return o;
}

export function clearOverlay() {
  const o = el("game-overlay");
  o.innerHTML = "";
  o.classList.remove("visible");
}

export function toast(msg, type = "info", ms = 2600) {
  const wrap = el("toast-wrap");
  const t = document.createElement("div");
  t.className = `toast toast-${type}`;
  t.textContent = msg;
  wrap.appendChild(t);
  requestAnimationFrame(() => t.classList.add("show"));
  setTimeout(() => {
    t.classList.remove("show");
    setTimeout(() => t.remove(), 350);
  }, ms);
}

export function openModal({ title, body = "", actions = [] }) {
  el("modal-title").innerHTML = title;
  el("modal-body").innerHTML = body;
  const act = el("modal-actions");
  act.innerHTML = "";
  for (const a of actions) {
    const b = document.createElement("button");
    b.className = `btn ${a.primary ? "btn-primary" : "btn-ghost"}`;
    b.innerHTML = a.label;
    b.onclick = () => {
      if (a.keepOpen) a.onClick && a.onClick();
      else {
        closeModal();
        a.onClick && a.onClick();
      }
    };
    act.appendChild(b);
  }
  el("modal").classList.add("visible");
}

export function closeModal() {
  el("modal").classList.remove("visible");
}

export function isModalOpen() {
  return el("modal").classList.contains("visible");
}
