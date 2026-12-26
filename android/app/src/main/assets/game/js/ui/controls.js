// Multi-touch mobile joystick, context action pads, build-mode tap mapping, and keyboard support

export class InputController {
  constructor({ stickZone, stickBase, stickKnob, canvas, onAction }) {
    this.stickZone = stickZone;
    this.stickBase = stickBase;
    this.stickKnob = stickKnob;
    this.canvas = canvas;
    this.onAction = onAction;

    this.keys = new Set();
    this.stickPointerId = null;
    this.stickOriginX = 0;
    this.stickOriginY = 0;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;

    this.buttons = {
      gas: false,
      brake: false,
      drift: false,
      sprint: false,
    };

    this._bindEvents();
  }

  _bindEvents() {
    // Analog Thumbstick Pointer Handling
    this.stickZone.addEventListener('pointerdown', (e) => {
      if (this.stickPointerId !== null) return;
      e.preventDefault();
      this.onAction?.('unlockAudio');
      this.stickPointerId = e.pointerId;
      this.stickZone.setPointerCapture(e.pointerId);
      const rect = this.stickZone.getBoundingClientRect();
      this.stickOriginX = e.clientX;
      this.stickOriginY = e.clientY;
      this.stickBase.style.left = `${e.clientX - rect.left}px`;
      this.stickBase.style.top = `${e.clientY - rect.top}px`;
      this.stickBase.classList.add('active');
      this._updateStick(e.clientX, e.clientY);
    });

    this.stickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      e.preventDefault();
      this._updateStick(e.clientX, e.clientY);
    });

    const endStick = (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      this.stickPointerId = null;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchSprint = false;
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
      this.stickBase.classList.remove('active');
    };
    this.stickZone.addEventListener('pointerup', endStick);
    this.stickZone.addEventListener('pointercancel', endStick);

    // Holdable Touch Buttons (Gas, Brake, Drift, Sprint)
    document.querySelectorAll('[data-hold-input]').forEach((btn) => {
      const key = btn.dataset.holdInput;
      const down = (e) => {
        e.preventDefault();
        this.onAction?.('unlockAudio');
        this.buttons[key] = true;
        btn.classList.add('pressed');
      };
      const up = (e) => {
        e.preventDefault();
        this.buttons[key] = false;
        btn.classList.remove('pressed');
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
    });

    // Tap Actions
    document.querySelectorAll('[data-tap-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onAction?.('unlockAudio');
        this.onAction?.(btn.dataset.tapAction);
      });
    });

    // Canvas Tap (for Build Mode grid placement / selection)
    this.canvas.addEventListener('pointerdown', (e) => {
      this.onAction?.('unlockAudio');
      this.onAction?.('canvasTap', { clientX: e.clientX, clientY: e.clientY });
    });

    // Keyboard Fallback for Desktop / Tablet Hardware Keyboards
    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      this.onAction?.('unlockAudio');
      if (k === 'e') this.onAction?.('interact');
      if (k === 'f') this.onAction?.('vehicleToggle');
      if (k === ' ') {
        e.preventDefault();
        this.onAction?.('attack');
      }
      if (k === 'q') this.onAction?.('cycleWeapon');
      if (k === 'r') this.onAction?.('cycleRadio');
      if (k === 'h') this.onAction?.('horn');
      if (k === 'p') this.onAction?.('openPhone');
      if (k === 'b') this.onAction?.('toggleBuild');
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });
  }

  _updateStick(cx, cy) {
    const maxDist = 48;
    const dx = cx - this.stickOriginX;
    const dy = cy - this.stickOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxDist, dist);
    const angle = Math.atan2(dy, dx);
    const nx = dist > 4 ? (Math.cos(angle) * clamped) / maxDist : 0;
    const ny = dist > 4 ? (Math.sin(angle) * clamped) / maxDist : 0;

    this.touchMoveX = nx;
    this.touchMoveY = ny;
    this.touchSprint = dist > maxDist * 0.88;

    const px = Math.cos(angle) * clamped;
    const py = Math.sin(angle) * clamped;
    this.stickKnob.style.transform = `translate(calc(-50% + ${px}px), calc(-50% + ${py}px))`;
  }

  getInput() {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) ky -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) ky += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) kx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) kx += 1;
    if (kx !== 0 && ky !== 0) {
      kx *= 0.7071;
      ky *= 0.7071;
    }

    const moveX = Math.abs(this.touchMoveX) > 0.04 ? this.touchMoveX : kx;
    const moveY = Math.abs(this.touchMoveY) > 0.04 ? this.touchMoveY : ky;

    return {
      moveX,
      moveY,
      sprint: this.buttons.sprint || this.touchSprint || this.keys.has('shift'),
      gas: this.buttons.gas || this.keys.has('w') || this.keys.has('arrowup'),
      brake: this.buttons.brake || this.keys.has('s') || this.keys.has('arrowdown'),
      drift: this.buttons.drift || this.keys.has(' '),
    };
  }
}
