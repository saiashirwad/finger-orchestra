export function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
}

export function buttonById(id: string): HTMLButtonElement {
  const el = byId(id);
  if (!(el instanceof HTMLButtonElement)) throw new Error(`#${id} is not a button`);
  return el;
}

export function selectById(id: string): HTMLSelectElement {
  const el = byId(id);
  if (!(el instanceof HTMLSelectElement)) throw new Error(`#${id} is not a select`);
  return el;
}

export function canvasById(id: string): HTMLCanvasElement {
  const el = byId(id);
  if (!(el instanceof HTMLCanvasElement)) throw new Error(`#${id} is not a canvas`);
  return el;
}

export function videoById(id: string): HTMLVideoElement {
  const el = byId(id);
  if (!(el instanceof HTMLVideoElement)) throw new Error(`#${id} is not a video`);
  return el;
}

export function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
}

export function fitCanvas(canvas: HTMLCanvasElement, maxDpr = 2) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = Math.min(maxDpr, devicePixelRatio);
  const width = Math.round(w * dpr);
  const height = Math.round(h * dpr);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return { w, h, dpr };
}
