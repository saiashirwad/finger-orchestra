import type { Parameters } from "./instrument.ts";
import { frames } from "./stereo.ts";

// The instrument is independent of this view. Only normalized gesture
// coordinates and the latest stereo block cross the boundary.
export function mountCanvas(canvas: HTMLCanvasElement, settings: Parameters) {
  const ctx = canvas.getContext("2d")!;
  let w = 0,
    h = 0,
    frame = 0;
  let amplitude = 0,
    peak = 0;
  const wave = new Float32Array(128);
  function draw() {
    frame = 0;
    ctx.clearRect(0, 0, w, h);
    amplitude += 0.28 * (peak - amplitude);
    peak *= 0.84;
    const center = settings.position;
    const size = Math.min(h * 0.46, w * 0.38);
    const tint = ctx.createLinearGradient(0, 0, w, 0);
    tint.addColorStop(0, "#726558");
    tint.addColorStop(0.24, "#e6b67c");
    tint.addColorStop(0.48, "#fff1d7");
    tint.addColorStop(0.74, "#cda274");
    tint.addColorStop(1, "#827566");
    ctx.strokeStyle = tint;
    ctx.globalCompositeOperation = "lighter";
    const steps = Math.min(460, Math.ceil(w / 2));
    for (let strand = 0; strand < 76; strand++) {
      const t = strand / 75;
      const v = t - 0.5;
      ctx.beginPath();
      ctx.lineWidth = 0.78;
      ctx.globalAlpha = 0.19 + 0.26 * Math.sin(Math.PI * t) ** 2;
      for (let j = 0; j <= steps; j++) {
        const u = j / steps;
        const arc = Math.sin(u * Math.PI);
        const a = (u - center) * 7.4;
        const bend = 0.25 * Math.sin(a + 0.7 + v * 1.1) + 0.12 * Math.cos(a * 1.65 - 0.3 + v * 3);
        const shape =
          v * (0.44 * Math.sin(a * 1.32 - 1.2) + 0.13) + 0.062 * Math.sin(a * 1.5 + t * 6);
        const ripple =
          amplitude * (wave[Math.floor(u * 127)] * 0.22 + 0.08 * Math.sin(36 * u + 10 * v));
        const y =
          0.5 * h +
          size * (arc * (bend + shape + (0.46 - settings.hardness) * 0.7 + ripple) + v * 0.075);
        ctx.lineTo(u * w, y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    if (peak > 0.004 || amplitude > 0.004) request();
  }
  function request() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  new ResizeObserver(() => {
    const ratio = Math.min(2, devicePixelRatio);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    request();
  }).observe(canvas);
  function drag(e: PointerEvent) {
    if (!w || !h) return;
    settings.position = Math.min(1, Math.max(0, e.offsetX / w));
    settings.hardness = 1 - Math.min(1, Math.max(0, e.offsetY / h));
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
    for (let i = 0; i < wave.length; i++) {
      const sample = 0.5 * (pcm[i * 4] + pcm[frames + i * 4]);
      wave[i] = 0.7 * wave[i] + 0.3 * sample;
      peak = Math.max(peak, Math.abs(sample));
    }
    request();
  }
  return { audio, request };
}
