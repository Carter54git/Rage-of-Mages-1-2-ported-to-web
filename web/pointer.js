let width = 0;
let height = 0;
let canvas;
let updateSprite;
let sprite;
let sampleTouch;
const point = [0, 0];
const clamp = (value, size) => Math.min(size - 1, Math.max(0, value));

globalThis.againromPointer = {
  layout(w, h) {
    if (w === width && h === height) return;
    if (width > 0) point[0] *= w / width;
    if (height > 0) point[1] *= h / height;
    width = w;
    height = h;
    point[0] = clamp(point[0], w);
    point[1] = clamp(point[1], h);
  },
  sampleTouch() {
    return sampleTouch?.() ?? null;
  },
  position() {
    return canvas && document.pointerLockElement === canvas ? point : null;
  },
  sprite(src, width, height, hotX, hotY, scale) {
    sprite = { src, width, height, hotX, hotY, scale };
    return updateSprite?.() ?? false;
  },
  hideSprite() {
    if (!sprite) return;
    sprite = undefined;
    updateSprite?.();
  },
};

export function attachPointerLock(target) {
  canvas = target;
  let requesting = false;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const locked = () => document.pointerLockElement === target;
  const release = () => { if (locked()) document.exitPointerLock(); };
  const reset = () => { requesting = false; };
  function placement() {
    const rect = target.getBoundingClientRect();
    const scale = Math.min(rect.width / width, rect.height / height);
    return {
      scale,
      x: rect.left + (rect.width - width * scale) / 2,
      y: rect.top + (rect.height - height * scale) / 2,
    };
  }
  const overlay = document.createElement("img");
  overlay.alt = "";
  Object.assign(overlay.style, {
    position: "fixed", left: "0", top: "0", zIndex: "10",
    pointerEvents: "none", imageRendering: "pixelated",
  });
  overlay.hidden = true;
  target.after(overlay);
  updateSprite = () => {
    overlay.hidden = !sprite || !locked();
    if (overlay.hidden) return false;
    const { scale, x, y } = placement();
    if (overlay.src !== sprite.src) overlay.src = sprite.src;
    const factor = scale * sprite.scale;
    overlay.style.width = `${sprite.width * factor}px`;
    overlay.style.height = `${sprite.height * factor}px`;
    overlay.style.transform = `translate(${x + point[0] * scale - sprite.hotX * factor}px, ${y + point[1] * scale - sprite.hotY * factor}px)`;
    return true;
  };

  let touchId = null;
  let touchPoint = null;
  const touchEdges = [];
  let touchDown = false;
  sampleTouch = () => {
    const edge = touchEdges.shift();
    if (edge) {
      touchDown = edge[2];
      return [...edge, true];
    }
    return touchDown ? touchPoint : null;
  };
  function localPoint(event, allowOutside) {
    if (width <= 0 || height <= 0) return null;
    const { scale, x, y } = placement();
    if (!(scale > 0)) return null;
    const px = (event.clientX - x) / scale;
    const py = (event.clientY - y) / scale;
    if (!allowOutside && (px < 0 || px >= width || py < 0 || py >= height)) return null;
    return [clamp(px, width), clamp(py, height), true];
  }
  function finishTouch(event) {
    if (touchId === null || (event && event.pointerId !== touchId)) return;
    if (event?.type === "pointerup") touchPoint = localPoint(event, true) ?? touchPoint;
    touchEdges.push([touchPoint[0], touchPoint[1], false]);
    touchId = null;
  }
  target.addEventListener("pointerdown", event => {
    if (event.pointerType === "mouse") return;
    event.preventDefault();
    if (touchId !== null || event.button !== 0) return;
    const start = localPoint(event, false);
    if (!start) return;
    touchId = event.pointerId;
    touchPoint = start;
    touchEdges.push(start);
    target.setPointerCapture(touchId);
  }, options);
  target.addEventListener("pointermove", event => {
    if (event.pointerId === touchId) touchPoint = localPoint(event, true) ?? touchPoint;
  }, options);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    target.addEventListener(type, finishTouch, options);
  }
  window.addEventListener("blur", () => {
    touchId = null;
    touchEdges.length = 0;
    touchDown = false;
  }, options);

  target.addEventListener("pointerdown", event => {
    if (event.pointerType !== "mouse" || event.button !== 0 || !target.requestPointerLock ||
        document.pointerLockElement || requesting || width <= 0 || height <= 0) return;
    const { scale, x, y } = placement();
    if (scale <= 0) return;
    const px = (event.clientX - x) / scale;
    const py = (event.clientY - y) / scale;
    if (px < 0 || px >= width || py < 0 || py >= height) return;
    point[0] = px;
    point[1] = py;
    requesting = true;
    try {
      target.requestPointerLock()?.catch(reset);
    } catch {
      reset();
    }
  }, options);

  document.addEventListener("mousemove", event => {
    if (!locked()) return;
    const { scale } = placement();
    if (scale <= 0) return;
    point[0] = clamp(point[0] + event.movementX / scale, width);
    point[1] = clamp(point[1] + event.movementY / scale, height);
    if (sprite) updateSprite();
  }, { ...options, capture: true });
  document.addEventListener("pointerlockchange", () => {
    reset();
    updateSprite();
    if (!document.hasFocus()) release();
  }, options);
  document.addEventListener("pointerlockerror", reset, options);
  window.addEventListener("blur", release, options);
  window.addEventListener("keydown", event => {
    if (!locked() || event.key !== "Escape") return;
    event.stopPropagation();
    release();
  }, { ...options, capture: true });

  return () => {
    controller.abort();
    release();
    overlay.remove();
    updateSprite = undefined;
    sprite = undefined;
    canvas = undefined;
    sampleTouch = undefined;
  };
}
