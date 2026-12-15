import { fitCanvas, node } from "./dom.ts";
import type { Parameters } from "./instrument.ts";
import { balance, chairs } from "./quartet.ts";
import { frames } from "./stereo.ts";

const tau = Math.PI * 2;
const hues = [
  [152, 208, 255],
  [236, 144, 225],
  [255, 172, 102],
  [90, 228, 201],
];
const rays = 768;
const count = 88000;
const { sin, cos, pow, abs } = Math;
function particles() {
  let seed = 43;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const dust = new Float32Array(count * 7);
  for (let i = 0; i < dust.length; i += 7) {
    const u = random(),
      v = random(),
      angle = tau * u;
    const noise = random() + random() + random() - 1.5;
    const petal = cos(8 * angle + 1.6 * sin(3 * angle) + v * 4);
    let r =
      0.19 +
      0.68 * v +
      (0.34 + 0.88 * v) *
        (0.11 * sin(7 * angle + 6 * v) + 0.082 * petal + 0.075 * sin(v * 15 + 2 * angle));
    let a = angle + 0.29 * sin(v * 5 + 0.5 * sin(angle * 5)) + 0.14 * v * petal;
    let strength = 0.46 + 0.45 * random();
    if (i < count * 7 * 0.14) {
      r = 0.13 + 0.68 * pow(v, 2) + 0.028 * noise;
      a = angle + 0.46 * r;
      strength *= 0.55;
    } else if (i < count * 7 * 0.27) {
      r = 0.77 + 0.4 * v + 0.16 * noise;
      strength *= 0.62 * (1 - v) + 0.05;
    } else r += noise * (0.007 + 0.026 * v * v);
    const sector = ((a / tau) * 4 + 5) % 4;
    const side = Math.floor(sector);
    const c = hues[side],
      next = hues[(side + 1) % 4];
    const mix = 0.5 - 0.5 * cos((sector - side) * Math.PI);
    dust[i] = cos(a) * r;
    dust[i + 1] = sin(a) * r;
    dust[i + 2] = Math.floor(((a / tau + 1) % 1) * rays);
    dust[i + 3] = 2 * v - 1;
    for (let k = 0; k < 3; k++) dust[i + 4 + k] = strength * (c[k] * (1 - mix) + next[k] * mix);
  }
  return dust;
}
export function mountCanvas(canvas: HTMLCanvasElement, settings: Parameters) {
  const ctx = canvas.getContext("2d")!;
  // Blur a small copy so a high-DPI screen does not stall audio scheduling.
  const glow = document.createElement("canvas");
  glow.width = glow.height = 192;
  const haze = glow.getContext("2d")!;
  const dust = particles();
  const layer = document.createElement("canvas");
  const ink = layer.getContext("2d")!;
  const bands = new Float32Array(rays);
  const twirl = new Float32Array(rays);
  const impulses: { start: number; note: number; force: number }[] = [];
  const compass = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ] as const;
  const quartet = chairs.map(({ name }, i) => ({
    name,
    x: compass[i][0],
    y: compass[i][1],
    family: i,
  }));
  const labels = quartet.map(({ name, x, y, family }) => {
    const button = node("button", "chair", name);
    button.hidden = !settings.bowed || settings.orchestra;
    button.style.setProperty("--hue", hues[family].join(" "));
    function select() {
      settings.x = x;
      settings.y = y;
      request();
    }
    button.addEventListener("click", select);
    button.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      select();
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.before(button);
    return { button, x, y };
  });

  let w = 0,
    h = 0,
    radius = 0,
    frame = 0;
  let image: ImageData;
  let level = 0,
    brightness = 0,
    peak = 0,
    high = 0,
    phase = 0,
    last = 0;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let x = settings.x,
    y = settings.y;
  function draw(now: number) {
    frame = 0;
    if (settings.orchestra) {
      for (const { button } of labels) button.hidden = true;
      return;
    }
    if (!radius) return;
    const elapsed = Math.min(60, now - last);
    last = now;
    level += 0.32 * (peak - level);
    peak *= 0.78;
    brightness += 0.3 * (high - brightness);
    high *= 0.74;
    phase += elapsed * 0.0023 * level;
    const targetX = settings.bowed ? settings.x : 2 * settings.position - 1;
    const targetY = settings.bowed ? settings.y : 2 * settings.hardness - 1;
    const glide = reduced ? 1 : 0.24;
    x += (targetX - x) * glide;
    y += (targetY - y) * glide;
    const weights = balance(x, y);
    labels.forEach(({ button }, i) => {
      button.hidden = !settings.bowed || settings.orchestra;
      if (button.hidden) return;
      const weight = weights[i];
      button.style.opacity = String(0.76 + 0.24 * Math.sqrt(weight));
      button.setAttribute("aria-pressed", String(weight > 0.93));
    });
    while (impulses.length && now - impulses[0].start > 1400) impulses.shift();
    const power = reduced ? 0 : level;
    for (let k = 0; k < rays; k++) {
      const a = (k / rays) * tau;
      const side = cos(a) * x - sin(a) * y;
      let pulse = 0;
      for (const hit of impulses) {
        const t = (now - hit.start) / 1400;
        const n = 3 + (hit.note % 9);
        pulse += 0.09 * hit.force * sin(n * a + t * 6 + hit.note) * Math.exp(-3 * t);
      }
      bands[k] = 1 + 0.16 * side + power * (0.24 + 0.18 * sin(a * 6 + phase)) + pulse;
      twirl[k] =
        0.14 * (x * sin(a) + y * cos(a)) +
        (reduced ? 0 : brightness) * 0.15 * sin(a * 8 + phase) +
        power * 0.18 * cos(a * 3 - phase);
    }
    const data = image.data;
    data.fill(0);
    const size = layer.width;
    const half = size / 2;
    const scale = size * 0.345;
    for (let i = 0; i < dust.length; i += 7) {
      const u = dust[i],
        v = dust[i + 1],
        k = dust[i + 2],
        turn = twirl[k] * dust[i + 3];
      const px = Math.floor(half + scale * (bands[k] * u - turn * v));
      const py = Math.floor(half + scale * (bands[k] * v + turn * u));
      if (px < 0 || py < 0 || px >= size || py >= size) continue;
      const idx = (py * size + px) * 4;
      const gain = 0.74 + 1.65 * (bands[k] - 1) + 0.14 * dust[i + 3];
      data[idx + 3] = 255;
      data[idx] += dust[i + 4] * gain;
      data[idx + 1] += dust[i + 5] * gain;
      data[idx + 2] += dust[i + 6] * gain;
    }
    ink.putImageData(image, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.globalCompositeOperation = "lighter";
    const span = radius / 0.345;
    ctx.drawImage(layer, -span / 2, -span / 2, span, span);
    haze.clearRect(0, 0, 192, 192);
    haze.filter = "blur(4px)";
    haze.drawImage(layer, 0, 0, 192, 192);
    ctx.globalAlpha = 0.65;
    ctx.drawImage(glow, -span / 2, -span / 2, span, span);
    ctx.restore();
    const cx = w / 2 + x * radius,
      cy = h / 2 - y * radius;
    ctx.shadowColor = "black";
    ctx.shadowBlur = 4;
    ctx.strokeStyle = "#ffffffbf";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(cx, cy, 10 + power * 10, 0, tau);
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, tau);
    ctx.fill();
    ctx.shadowBlur = 0;
    if (
      abs(x - targetX) + abs(y - targetY) > 0.001 ||
      (!reduced && (impulses.length || level > 0.003))
    )
      request();
  }
  function request() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function resize() {
    const size = fitCanvas(canvas);
    w = size.w;
    h = size.h;
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    radius = Math.max(1, Math.min(w * 0.324, h * 0.332));
    layer.width = layer.height = Math.round(Math.min(1060, Math.max(580, radius * 3.6)));
    image = ink.createImageData(layer.width, layer.height);
    const dx = Math.min(w * 0.5 - 46, radius * 1.24 + 28),
      dy = Math.min(h * 0.5 - 26, radius * 1.19 + 12);
    labels.forEach(({ button, x: ax, y: ay }) => {
      button.style.left = w * 0.5 + ax * dx + "px";
      button.style.top = h * 0.5 - ay * dy + "px";
    });
    if (!settings.orchestra) request();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  function drag(e: PointerEvent) {
    if (!w || !h) return;
    if (settings.bowed) {
      const dx = (e.offsetX - w / 2) / radius,
        dy = (h / 2 - e.offsetY) / radius;
      const scale = Math.max(1, Math.hypot(dx, dy));
      settings.x = dx / scale;
      settings.y = dy / scale;
    } else {
      settings.position = Math.min(1, Math.max(0, e.offsetX / w));
      settings.hardness = 1 - Math.min(1, Math.max(0, e.offsetY / h));
    }
    request();
  }
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag(e);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) drag(e);
  });
  function audio(pcm: Float32Array) {
    if (reduced || settings.orchestra) return;
    let sum = 0,
      diff = 0,
      prior = pcm[0];
    for (let i = 0; i < frames; i++) {
      const sample = 0.5 * (pcm[i] + pcm[frames + i]);
      sum += sample * sample;
      diff += (sample - prior) ** 2;
      prior = sample;
    }
    peak = Math.max(peak, Math.min(0.55, Math.sqrt(sum / frames) * 1.8));
    high = Math.max(high, Math.min(0.64, Math.sqrt(diff / frames) * 15));
    request();
  }
  function strike(note: number, force: number) {
    if (reduced || settings.orchestra) return;
    if (impulses.length === 8) impulses.shift();
    impulses.push({ note, force, start: performance.now() });
    request();
  }
  function hide() {
    labels.forEach(({ button }) => {
      button.hidden = true;
    });
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }
  return { audio, request, strike, hide };
}
