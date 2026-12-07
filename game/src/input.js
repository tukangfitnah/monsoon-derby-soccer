// Input only: keyboard and mouse become one small action object the world consumes.
// Keys are latched on the event and consumed by the fixed step, so a press is never
// lost between frames. Mouse aim is read in logical field coordinates.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SHOOT = 4;
export const ACTION_PASS = 8;
export const ACTION_TACKLE = 16;
export const ACTION_SPRINT = 32;
export const ACTION_DRINK = 64;

const KEY_ACTIONS = {
  Enter: ACTION_CONFIRM,
  Space: ACTION_CONFIRM | ACTION_SHOOT,
  KeyR: ACTION_CONFIRM,
  KeyP: ACTION_PAUSE,
  Escape: ACTION_PAUSE,
  KeyX: ACTION_PASS,
  KeyC: ACTION_TACKLE,
  KeyE: ACTION_DRINK,
  Digit1: ACTION_DRINK,
  ShiftLeft: ACTION_SPRINT,
  ShiftRight: ACTION_SPRINT,
};

const MOVE_KEYS = {
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
};

export function createInput(canvas, toField) {
  const held = new Set();
  const pressed = new Set();
  const mouse = { x: 640, y: 360, down: false, rightDown: false };
  let sprintHeld = false;

  function codeOf(event) {
    return event.code;
  }

  function onKeyDown(event) {
    const code = codeOf(event);
    if (MOVE_KEYS[code] || KEY_ACTIONS[code] || code === 'Space') event.preventDefault();
    if (!event.repeat) pressed.add(code);
    held.add(code);
    if (code === 'ShiftLeft' || code === 'ShiftRight') sprintHeld = true;
  }

  function onKeyUp(event) {
    const code = codeOf(event);
    held.delete(code);
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      sprintHeld = held.has('ShiftLeft') || held.has('ShiftRight');
    }
  }

  function onMouseMove(event) {
    const point = toField(event.clientX, event.clientY);
    mouse.x = point.x;
    mouse.y = point.y;
  }

  function onMouseDown(event) {
    const point = toField(event.clientX, event.clientY);
    mouse.x = point.x;
    mouse.y = point.y;
    if (event.button === 0) {
      mouse.down = true;
      pressed.add('MouseLeft');
    } else if (event.button === 2) {
      mouse.rightDown = true;
      pressed.add('MouseRight');
    }
    event.preventDefault();
  }

  function onMouseUp(event) {
    if (event.button === 0) mouse.down = false;
    if (event.button === 2) mouse.rightDown = false;
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('contextmenu', onContextMenu);

  /** Movement direction this frame, normalised, from WASD / arrow keys. */
  function direction() {
    let x = 0;
    let y = 0;
    for (const code of held) {
      const move = MOVE_KEYS[code];
      if (move) {
        x += move[0];
        y += move[1];
      }
    }
    if (x === 0 && y === 0) return { x: 0, y: 0 };
    const length = Math.hypot(x, y);
    return { x: x / length, y: y / length };
  }

  /** Bit flags of actions pressed since the last take, then cleared. */
  function takeActions() {
    let actions = 0;
    for (const code of pressed) {
      if (KEY_ACTIONS[code]) actions |= KEY_ACTIONS[code];
    }
    if (pressed.has('MouseLeft')) actions |= ACTION_SHOOT | ACTION_CONFIRM;
    if (pressed.has('MouseRight')) actions |= ACTION_PASS;
    pressed.clear();
    return actions;
  }

  return {
    direction,
    takeActions,
    sprintHeld() {
      return sprintHeld;
    },
    mouse() {
      return { x: mouse.x, y: mouse.y };
    },
    /** True while the left mouse button is held (aims the shot). */
    mouseDown() {
      return mouse.down;
    },
  };
}
