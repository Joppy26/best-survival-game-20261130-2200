// Keyboard and pointer input. Held keys steer and gather; one-shot presses
// (attack, eat, build, pause, confirm) are queued as flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.
// Clicking attacks toward the click point; the mouse position also aims the axe.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_ATTACK = 4;
export const ACTION_EAT = 8;
export const ACTION_BUILD_MENU = 16;
export const ACTION_BUILD_FIRE = 32;
export const ACTION_BUILD_SHELTER = 64;
export const ACTION_BUILD_TRAP = 128;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const GATHER = new Set(['KeyE']);
const CONFIRM = new Set(['Enter']);
const ATTACK = new Set(['Space']);
const EAT = new Set(['KeyQ']);
const BUILD_MENU = new Set(['KeyB']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let mouse = { x: 0, y: 0, inside: false };

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code) || DOWN.has(event.code) || LEFT.has(event.code) || RIGHT.has(event.code) || GATHER.has(event.code)) {
      held.add(event.code);
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (ATTACK.has(event.code)) {
      if (!event.repeat) actions |= ACTION_ATTACK;
    } else if (EAT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_EAT;
    } else if (BUILD_MENU.has(event.code)) {
      if (!event.repeat) actions |= ACTION_BUILD_MENU;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (event.code === 'Digit1') {
      if (!event.repeat) actions |= ACTION_BUILD_FIRE;
    } else if (event.code === 'Digit2') {
      if (!event.repeat) actions |= ACTION_BUILD_SHELTER;
    } else if (event.code === 'Digit3') {
      if (!event.repeat) actions |= ACTION_BUILD_TRAP;
    } else {
      return;
    }
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    held.clear();
  });
  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top, inside: true };
  });
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top, inside: true };
    actions |= ACTION_ATTACK;
  });

  const has = (set) => {
    for (const code of set) if (held.has(code)) return true;
    return false;
  };

  return {
    /** Normalised movement vector, {x, y}, from the held keys. */
    move() {
      const x = (has(RIGHT) ? 1 : 0) - (has(LEFT) ? 1 : 0);
      const y = (has(DOWN) ? 1 : 0) - (has(UP) ? 1 : 0);
      if (x === 0 && y === 0) return { x: 0, y: 0 };
      const length = Math.hypot(x, y);
      return { x: x / length, y: y / length };
    },
    gathering() {
      return has(GATHER);
    },
    mouse() {
      return mouse;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
