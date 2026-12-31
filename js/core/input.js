// Unified keyboard + touch input. Games ask `pressed(...)` for one-shot
// actions and `isDown(...)` for held keys. `endFrame()` is called by the
// engine after every update so "pressed" only fires once.

const KEY_ALIASES = {
  left: ["ArrowLeft", "KeyA"],
  right: ["ArrowRight", "KeyD"],
  up: ["ArrowUp", "KeyW"],
  down: ["ArrowDown", "KeyS"],
  jump: ["Space", "ArrowUp", "KeyW"],
  action: ["Space", "Enter"],
  pause: ["Escape", "KeyP"],
  shoot: ["Space", "KeyJ"],
  // Camera orbit (perspective rotate)
  orbitLeft: ["KeyQ"],
  orbitRight: ["KeyE"],
  orbitPitchUp: ["KeyR"],
  orbitPitchDown: ["KeyF"],
};

class InputManager {
  constructor() {
    this.down = new Set();
    this.justPressed = new Set();
    this.swipeQueue = [];
    this.tapQueue = [];
    this.pointerQueue = [];
    this.enabled = true;
    this._touchStart = null;
    this._bound = [];
  }

  attach() {
    const onKeyDown = (e) => {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code)) e.preventDefault();
      if (!this.enabled) return;
      if (!e.repeat) {
        this.down.add(e.code);
        this.justPressed.add(e.code);
      }
    };
    const onKeyUp = (e) => {
      this.down.delete(e.code);
    };
    const onBlur = () => {
      this.down.clear();
      this.justPressed.clear();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    this._bound.push(["keydown", onKeyDown], ["keyup", onKeyUp], ["blur", onBlur]);

    // Touch: swipe detection + tap
    const onTouchStart = (e) => {
      if (!this.enabled) return;
      const t = e.changedTouches[0];
      this._touchStart = { x: t.clientX, y: t.clientY, t: performance.now() };
    };
    const onTouchEnd = (e) => {
      if (!this.enabled || !this._touchStart) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - this._touchStart.x;
      const dy = t.clientY - this._touchStart.y;
      const adx = Math.abs(dx);
      const ady = Math.abs(dy);
      const dt = performance.now() - this._touchStart.t;
      if (Math.max(adx, ady) > 28) {
        const dir = adx > ady ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
        this.swipeQueue.push(dir);
      } else if (dt < 400) {
        this.tapQueue.push({ x: t.clientX, y: t.clientY });
      }
      this._touchStart = null;
    };
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    this._bound.push(["touchstart", onTouchStart], ["touchend", onTouchEnd]);

    // Mouse clicks (touch already feeds tapQueue via touchend)
    const onPointerDown = (e) => {
      if (!this.enabled || e.pointerType === "touch") return;
      this.pointerQueue.push({ x: e.clientX, y: e.clientY });
      this.tapQueue.push({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener("pointerdown", onPointerDown);
    this._bound.push(["pointerdown", onPointerDown]);
  }

  detach() {
    for (const [type, fn] of this._bound) window.removeEventListener(type, fn);
    this._bound = [];
  }

  _codes(name) {
    return KEY_ALIASES[name] || [name];
  }

  isDown(name) {
    return this._codes(name).some((c) => this.down.has(c));
  }

  pressed(name) {
    return this._codes(name).some((c) => this.justPressed.has(c));
  }

  // Consume a queued swipe direction (or null)
  swipe() {
    return this.swipeQueue.shift() || null;
  }

  tap() {
    return this.tapQueue.shift() || null;
  }

  pointer() {
    return this.pointerQueue.shift() || null;
  }

  hasSwipe() {
    return this.swipeQueue.length > 0;
  }

  endFrame() {
    this.justPressed.clear();
  }

  clearQueues() {
    this.swipeQueue.length = 0;
    this.tapQueue.length = 0;
    this.pointerQueue.length = 0;
  }
}

export const Input = new InputManager();
