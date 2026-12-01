// input.js — keyboard and mouse state for the game.
// Tracks keys currently held, keys pressed this frame (edge), and the
// mouse position plus a click edge, all relative to the canvas.

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, down: false, clicked: false };

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (!held.has(key)) pressed.add(key);
    held.add(key);
    if (key.startsWith("arrow")) event.preventDefault();
  });
  window.addEventListener("keyup", (event) => {
    held.delete(event.key.toLowerCase());
  });
  window.addEventListener("blur", () => {
    held.clear();
  });

  function toCanvasCoords(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    mouse.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  }
  canvas.addEventListener("mousemove", toCanvasCoords);
  canvas.addEventListener("mousedown", (event) => {
    toCanvasCoords(event);
    mouse.down = true;
    mouse.clicked = true;
  });
  window.addEventListener("mouseup", () => {
    mouse.down = false;
  });

  return {
    held,
    pressed,
    mouse,
    isDown(key) {
      return held.has(key);
    },
    wasPressed(key) {
      return pressed.has(key);
    },
    endFrame() {
      pressed.clear();
      mouse.clicked = false;
    },
  };
}
