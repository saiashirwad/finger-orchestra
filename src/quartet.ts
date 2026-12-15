import { d, std } from "typegpu";

import { frames, rate } from "./stereo.ts";

// Clockwise from twelve o'clock. Keep pitch classes stable through a morph.
// Coordinates are normalized to the radius of the compass, positive Y up.
export function balance(x: number, y: number) {
  const total = Math.abs(x) + Math.abs(y);
  const center = Math.max(0, 1 - total) * 0.25;
  const norm = Math.max(1, total);
  return [y, x, -y, -x].map((v) => center + Math.max(v, 0) / norm);
}
export const chairs = [
  { name: "Violin", register: 2, air: 282, wood: 480, bridge: 2760, rise: 0.052, pan: -0.28 },
  { name: "Viola", register: 1, air: 222, wood: 395, bridge: 2040, rise: 0.076, pan: 0.23 },
  { name: "Cello", register: 0.5, air: 101, wood: 193, bridge: 1220, rise: 0.098, pan: 0.14 },
  { name: "Double bass", register: 0.25, air: 62, wood: 114, bridge: 760, rise: 0.148, pan: -0.08 },
] as const;

function peak(f: number, center: number, q: number) {
  "use gpu";
  const u = ((f - center) * q) / center;
  return 1 / (1 + u * u);
}

// Modal approximation of periodic stick-slip motion. Two polarizations per
// string share a bow stroke. The resonances approximate each body's response.
export function bow(
  note: d.v4f,
  h: number,
  vertical: boolean,
  profile: d.v4f,
  chair: d.v4f,
  material: d.v4f,
  expression: number,
  previous: number,
  release: number,
) {
  "use gpu";
  const pitch = note.x * profile.x;
  const age = note.z;
  const touch = note.w;
  const pressure = 0.18 + 0.46 * touch + 0.36 * expression;
  const rise = chair.x * (1.52 - 0.89 * touch) * std.select(1.65, 1, vertical);
  const seed = 0.05 * pitch + profile.x;
  const vibrato = std.sin(age * (30 + profile.x * 2.5) + seed);
  const onset = std.exp(-age / rise);
  const flex = material.x * 0.00000052 * (h * h - 1);
  const bend = 0.0028 * material.y * vibrato * (1 - onset) - 0.0016 * onset;
  const f =
    pitch * h * (1 + bend + flex) +
    std.select(std.min(0.00052 * pitch * h, 1.2) * material.y, 0, vertical);
  const speed = 0.96 + 0.04 * std.sin(2.4 * age + seed);
  const contact = 0.19 - 0.099 * pressure + 0.009 * std.sin(1.43 * age + seed);
  const a = Math.PI * h * contact;
  const node = 0.34 + 0.66 * std.abs(std.sin(a) / a);
  const bridge =
    1 +
    material.z *
      (0.95 * peak(f, profile.y, 4) +
        1.24 * peak(f, profile.z, 4.9) +
        1.26 * peak(f, profile.w, 2.25) +
        0.55 * peak(f, profile.z * 1.28, 5) -
        0.42);
  const bandwidth = (profile.w * 0.86 + 1100) * (0.34 + pressure);
  const color = (1 - std.smoothstep(15600, 20500, f)) / (1 + (f / bandwidth) * (f / bandwidth));
  const harmonic = node * std.pow(h, -1.15 + 0.46 * pressure);
  const stroke = touch * (0.69 + 0.31 * material.w) * (0.78 + 0.32 * pressure) * speed;
  const body = std.select(0.64, 1, vertical) * bridge * harmonic * color;
  const level = std.select(0, stroke, note.y === 1);
  const loss = std.select(release + 0.00065 * f, (2.8 + pressure) / rise, note.y === 1);
  let energy = d.f32(level + (previous - level) * std.exp((-loss * frames) / rate));
  if (note.y === 0 || note.y === 3) energy = 0;
  const pan = chair.y + std.select(-0.34, 0.26, vertical);
  return d.vec4f(f, 0.131 * chair.z * body * energy, pan, energy);
}
