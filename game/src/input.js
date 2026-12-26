// Keyboard and mouse: held keys, one-shot presses, wheel zoom, click swing.
export function makeInput(canvas, onFirstGesture) {
  const held = new Set(), pressed = new Set();
  const input = {
    held, pressed, wheel: 0, mouseX: 0, mouseY: 0, clicked: false,
    axis() {
      let x = 0, y = 0;
      if (held.has('KeyA') || held.has('ArrowLeft')) x -= 1;
      if (held.has('KeyD') || held.has('ArrowRight')) x += 1;
      if (held.has('KeyW') || held.has('ArrowUp')) y -= 1;
      if (held.has('KeyS') || held.has('ArrowDown')) y += 1;
      const len = Math.hypot(x, y);
      return len ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    sprinting() { return held.has('ShiftLeft') || held.has('ShiftRight'); },
    endFrame() { pressed.clear(); input.wheel = 0; input.clicked = false; },
  };
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    held.add(e.code);
    onFirstGesture();
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); input.wheel += Math.sign(e.deltaY); }, { passive: false });
  canvas.addEventListener('mousemove', (e) => { input.mouseX = e.clientX; input.mouseY = e.clientY; });
  canvas.addEventListener('mousedown', (e) => {
    input.mouseX = e.clientX; input.mouseY = e.clientY; input.clicked = true; onFirstGesture();
  });
  // Touch: left half is a virtual stick, right half taps to interact.
  let stickId = null, stickOx = 0, stickOy = 0;
  canvas.addEventListener('touchstart', (e) => {
    onFirstGesture();
    for (const t of e.changedTouches) {
      if (t.clientX < window.innerWidth / 2 && stickId === null) { stickId = t.identifier; stickOx = t.clientX; stickOy = t.clientY; }
      else pressed.add('KeyE');
    }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier !== stickId) continue;
      const dx = t.clientX - stickOx, dy = t.clientY - stickOy;
      held.delete('KeyA'); held.delete('KeyD'); held.delete('KeyW'); held.delete('KeyS');
      if (dx < -18) held.add('KeyA'); if (dx > 18) held.add('KeyD');
      if (dy < -18) held.add('KeyW'); if (dy > 18) held.add('KeyS');
    }
    e.preventDefault();
  }, { passive: false });
  const endTouch = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) { stickId = null; held.delete('KeyA'); held.delete('KeyD'); held.delete('KeyW'); held.delete('KeyS'); }
    }
  };
  canvas.addEventListener('touchend', endTouch);
  canvas.addEventListener('touchcancel', endTouch);
  return input;
}
