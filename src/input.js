// Unified input: keyboard, touch/mouse virtual joystick, gamepad.
export class Input {
  constructor(surface, ui) {
    this.keys = new Set();
    this.joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.dashQueued = false;
    this.mode = 'floating';
    this.onPause = null;
    this.enabled = false;
    this.lastDevice = 'keyboard';
    this.surface = surface;
    this.base = ui.querySelector('#joy');
    this.knob = ui.querySelector('#joy .knob');
    const prevent = (e) => { if (this.enabled) e.preventDefault(); };
    const typing = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
    window.addEventListener('keydown', (e) => {
      if (e.repeat || typing(e)) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      this.lastDevice = 'keyboard';
      if ((k === ' ' || k === 'shift' || k === 'k') && this.enabled) { this.dashQueued = true; e.preventDefault(); }
      if ((k === 'escape' || k === 'p') && this.onPause) this.onPause();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => { this.keys.clear(); this.release(); });
    surface.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.button === 2) { this.dashQueued = true; return; }
      if (this.joy.active) return;
      this.lastDevice = e.pointerType === 'mouse' ? 'mouse' : 'touch';
      surface.setPointerCapture?.(e.pointerId);
      const fixed = this.mode === 'fixed' && e.pointerType !== 'mouse';
      this.joy = { active: true, id: e.pointerId, ox: fixed ? 110 : e.clientX, oy: fixed ? window.innerHeight - 130 : e.clientY, x: e.clientX, y: e.clientY, t: performance.now() };
      this.showJoy(true);
      this.updateJoyVis();
    });
    surface.addEventListener('pointermove', (e) => {
      if (!this.joy.active || e.pointerId !== this.joy.id) return;
      this.joy.x = e.clientX; this.joy.y = e.clientY;
      this.updateJoyVis();
    });
    const end = (e) => { if (e.pointerId === this.joy.id) this.release(); };
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', end);
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    surface.addEventListener('touchmove', prevent, { passive: false });
    window.addEventListener('gamepadconnected', () => { this.lastDevice = 'gamepad'; });
  }
  release() { this.joy.active = false; this.joy.id = null; this.showJoy(false); }
  showJoy(v) { if (this.base) this.base.classList.toggle('on', v); }
  updateJoyVis() {
    if (!this.base) return;
    const j = this.joy, R = 56;
    let dx = j.x - j.ox, dy = j.y - j.oy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = dx / d * R; dy = dy / d * R; }
    this.base.style.transform = `translate(${j.ox - 70}px, ${j.oy - 70}px)`;
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }
  dash() { this.dashQueued = true; }
  read() {
    let mx = 0, my = 0;
    const k = this.keys;
    if (k.has('a') || k.has('arrowleft')) mx -= 1;
    if (k.has('d') || k.has('arrowright')) mx += 1;
    if (k.has('w') || k.has('arrowup') || k.has('z')) my -= 1;
    if (k.has('s') || k.has('arrowdown')) my += 1;
    if (this.joy.active) {
      const R = 56;
      const dx = this.joy.x - this.joy.ox, dy = this.joy.y - this.joy.oy, d = Math.hypot(dx, dy);
      if (d > 6) { const m = Math.min(1, d / R); mx = (dx / d) * m; my = (dy / d) * m; }
    }
    let dash = this.dashQueued;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (Math.hypot(ax, ay) > 0.18) { mx = ax; my = ay; this.lastDevice = 'gamepad'; }
      if (gp.buttons[12]?.pressed) my = -1;
      if (gp.buttons[13]?.pressed) my = 1;
      if (gp.buttons[14]?.pressed) mx = -1;
      if (gp.buttons[15]?.pressed) mx = 1;
      const dashBtn = gp.buttons[0]?.pressed || gp.buttons[5]?.pressed || gp.buttons[7]?.pressed;
      if (dashBtn && !this.padDash) dash = true;
      this.padDash = dashBtn;
      const start = gp.buttons[9]?.pressed;
      if (start && !this.padStart && this.onPause) this.onPause();
      this.padStart = start;
    }
    const l = Math.hypot(mx, my);
    if (l > 1) { mx /= l; my /= l; }
    this.dashQueued = false;
    return { mx, my, dash };
  }
}
