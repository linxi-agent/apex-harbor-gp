// Player input: keyboard driving keys plus on-screen touch buttons.
// Menu clicks are handled by main.js; this module only reports held keys.

const keysDown = new Set();
const touchState = { left: false, right: false, gas: false, brake: false };
let pressedOnce = new Set();

export function initInput(canvas) {
  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      event.preventDefault();
    }
    if (!keysDown.has(key)) pressedOnce.add(key);
    keysDown.add(key);
  });
  window.addEventListener("keyup", (event) => {
    keysDown.delete(event.key.toLowerCase());
  });
  window.addEventListener("blur", () => keysDown.clear());

  const stage = document.getElementById("stage");
  if ("ontouchstart" in window && stage) stage.classList.add("touch");
  bindTouchButton("touch-left", "left");
  bindTouchButton("touch-right", "right");
  bindTouchButton("touch-gas", "gas");
  bindTouchButton("touch-brake", "brake");
  if (canvas) canvas.addEventListener("contextmenu", (event) => event.preventDefault());
}

function bindTouchButton(id, field) {
  const el = document.getElementById(id);
  if (!el) return;
  const on = (event) => {
    event.preventDefault();
    touchState[field] = true;
  };
  const off = (event) => {
    event.preventDefault();
    touchState[field] = false;
  };
  el.addEventListener("touchstart", on, { passive: false });
  el.addEventListener("touchend", off, { passive: false });
  el.addEventListener("mousedown", on);
  el.addEventListener("mouseup", off);
  el.addEventListener("mouseleave", off);
}

export function readPlayerInput() {
  let steer = 0;
  if (keysDown.has("a") || keysDown.has("arrowleft") || touchState.left) steer -= 1;
  if (keysDown.has("d") || keysDown.has("arrowright") || touchState.right) steer += 1;
  const throttle = keysDown.has("w") || keysDown.has("arrowup") || touchState.gas ? 1 : 0;
  const brake = keysDown.has("s") || keysDown.has("arrowdown") || touchState.brake ? 1 : 0;
  const handbrake = keysDown.has(" ") || keysDown.has("shift");
  return { steer, throttle, brake, handbrake };
}

export function wasPressed(key) {
  return pressedOnce.has(key);
}

export function endInputFrame() {
  pressedOnce = new Set();
}

export function clearInput() {
  keysDown.clear();
  pressedOnce.clear();
}
