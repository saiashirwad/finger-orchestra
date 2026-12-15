import tgpu, { common, d, std } from "typegpu";

import type { Root } from "./gpu.ts";
import { sections } from "./stage.ts";

export type DeskReading = { x: number; y: number; level: number };

export function light(root: Root, canvas: HTMLCanvasElement) {
  const context = root.configureContext({ canvas, alphaMode: "opaque" });
  const positions = root.createUniform(d.arrayOf(d.vec4f, sections.length));
  const scene = root.createUniform(d.vec4f);
  const colors = root.createUniform(d.arrayOf(d.vec4f, 3), [
    d.vec4f(1, 0.85, 0.63, 1),
    d.vec4f(0.22, 0.92, 0.85, 1),
    d.vec4f(1, 0.49, 0.16, 1),
  ]);
  const pipe = root.createRenderPipeline({
    vertex: common.fullScreenTriangle,
    fragment: tgpu.fragmentFn({ in: { uv: d.vec2f }, out: d.vec4f })(({ uv }) => {
      "use gpu";
      let rgb = d.vec3f(0);
      const t = scene.$.x;
      if (uv.y > 0.38) {
        for (let i = d.u32(0); i < 12; i++) {
          const p = positions.$[i];
          const dx = (uv.x - p.x) * 12;
          if (std.abs(dx) > 2.2) continue;
          const a = p.z;
          const y = (p.y - uv.y) * scene.$.y;
          const peak = std.exp(-3 * dx * dx);
          const shape = peak * (0.07 + a * 0.94);
          const wave = y - shape * (0.64 + 0.1 * std.sin(dx * 6 + t * 3 + d.f32(i)));
          const v = wave / (0.032 + shape * 0.34);
          const strands = std.pow(0.5 + 0.5 * std.cos(v * 19 + dx * 3), 10);
          const glow = std.exp(-v * v) * (0.055 + 0.61 * strands);
          const halo = std.exp(-dx * dx * 2 - y * y * 2);
          const core = std.exp(-std.abs(y) * 48 - dx * dx);
          const strength =
            (0.13 + a * 1.4) * (glow * std.exp(-dx * dx) + 0.34 * halo + 0.55 * core);
          rgb = std.add(rgb, std.mul(colors.$[d.u32(i / 4)].xyz, strength));
        }
      }
      return d.vec4f(rgb.x, rgb.y, rgb.z, 1);
    }),
    targets: { format: navigator.gpu.getPreferredCanvasFormat() },
  });
  const readings: DeskReading[] = sections.map((_, i) => ({
    x: (i + 0.5) / sections.length,
    y: 0,
    level: 0,
  }));
  let last = 0;
  return (now: number, levels: Float32Array, active: boolean) => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return undefined;
    const scale = Math.min(1, 1600 / w);
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
    }
    const dt = now - last;
    last = now;
    const vertical = 5;
    for (const [i, reading] of readings.entries()) {
      const y = 0.81 + 0.09 * (2 * reading.x - 1) ** 2;
      const target = active ? 1 - Math.exp(-levels[i] * 23) : 0;
      reading.y = y;
      const ms = target > reading.level ? 40 : 165;
      reading.level += (target - reading.level) * (1 - Math.exp(-dt / ms));
    }
    scene.write(d.vec4f(now * 0.001, vertical, 0, 0));
    positions.write(readings.map((reading) => d.vec4f(reading.x, reading.y, reading.level, 0)));
    pipe
      .withColorAttachment({
        view: context,
        clearValue: [0, 0, 0, 1],
        loadOp: "clear",
        storeOp: "store",
      })
      .draw(3);
    return readings;
  };
}
