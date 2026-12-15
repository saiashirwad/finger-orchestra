import tgpu, { d, std } from "typegpu";

import type { Expression } from "./mappings.ts";
import { radiationGains } from "./radiation.ts";
import { releaseRate } from "./silkwood.ts";
import { gains, plays, type Mix, register, sections } from "./stage.ts";
import { frames, rate, stereo } from "./stereo.ts";
import { voiceCount } from "./voices.ts";

const players = 4;
const partials = 32;
const desks = sections.length * voiceCount;
const paths = desks * players;
export const orchestraModes = paths * partials;
const ring = 1536;
const tau = Math.PI * 2;

// Low cavity resonance, projection peak (Hz), attack time (s), radiation gain.
const bodies = [
  [280, 2750, 0.06, 1.0],
  [225, 2050, 0.074, 0.98],
  [105, 1170, 0.084, 1.24],
  [62, 700, 0.105, 1.33],
  [460, 1750, 0.042, 1.05],
  [630, 1420, 0.035, 0.95],
  [270, 1460, 0.048, 0.85],
  [220, 515, 0.058, 0.72],
  [310, 830, 0.072, 0.68],
  [630, 2020, 0.036, 1.03],
  [295, 1050, 0.052, 0.87],
  [92, 430, 0.082, 1.03],
];

function peak(f: number, center: number, q: number) {
  "use gpu";
  const u = ((f - center) * q) / center;
  return 1 / (1 + u * u);
}

// Prescribed periodic motion at the contact. The returning wave loads the
// driver. Pressure and flow here are dimensionless, relative to full scale.
export function drive(section: number, phase: number, pressure: number, back: number) {
  "use gpu";
  if (section < 4) {
    // Helmholtz motion: a long stick followed by a short return slip.
    const slip = 0.117 - 0.076 * pressure;
    const displacement = std.min(phase / (1 - slip), (1 - phase) / slip);
    const relative = 2 * displacement - 1 - 0.24 * back;
    return std.tanh(relative * (1.04 + 0.53 * pressure));
  }
  const motion = std.sin(tau * phase);
  if (section === 4)
    return (
      std.tanh(
        (1 + 0.7 * pressure) * motion - 0.22 * back + 0.28 + 0.064 * std.sin(2 * tau * phase),
      ) - 0.16
    );
  const drop = std.max(0.01, 0.69 + 0.28 * pressure - 0.23 * back);
  if (section < 8) {
    // A single reed closes more symmetrically than a double reed.
    if (section === 6)
      return std.tanh((2.2 + pressure) * motion + 0.17 - 0.15 * back) * std.sqrt(drop);
    const gap = std.max(0, 0.16 + motion - 0.46 * drop + 0.28 * std.sin(2 * tau * phase));
    return (1.9 * gap - 0.6) * std.sqrt(drop);
  }
  const aperture = std.max(
    0,
    motion + 0.06 - 0.38 * pressure + 0.13 * back + 0.29 * std.sin(2 * tau * phase + 0.32),
  );
  return (2.05 * aperture * (0.52 + 0.61 * aperture) - 0.53) * std.sqrt(drop);
}

export function createOrchestra(
  root: Awaited<ReturnType<typeof tgpu.init>>,
  levels = new Float32Array(sections.length),
) {
  const { samples, pickup, render, output } = stereo(root, orchestraModes, sections.length);
  const articulations = root.createReadonly(d.arrayOf(d.f32, desks));
  const notes = root.createReadonly(d.arrayOf(d.vec4f, desks));
  const geometry = root.createUniform(
    d.arrayOf(d.vec4f, sections.length),
    bodies.map((b) => d.vec4f(b[0], b[1], b[2], b[3])),
  );
  const calibration = root.createUniform(
    d.arrayOf(d.vec4f, (sections.length * partials) / 4),
    radiationGains.flatMap((row) =>
      Array.from({ length: partials / 4 }, (_, i) =>
        d.vec4f(row[i * 4], row[i * 4 + 1], row[i * 4 + 2], row[i * 4 + 3]),
      ),
    ),
  );
  const seats = root.createReadonly(
    d.arrayOf(d.f32, sections.length),
    sections.map((s) => s.pan),
  );
  const technique = root.createUniform(d.vec4f);
  const control = root.createUniform(d.vec4f);
  const waves = root.createMutable(d.arrayOf(d.f32, paths * ring));
  const pathState = root.createMutable(d.arrayOf(d.vec4f, paths));
  const force = root.createMutable(d.arrayOf(d.f32, paths * frames));
  const modes = root.createMutable(d.arrayOf(d.vec4f, orchestraModes));

  const excite = root.createComputePipeline({
    compute: tgpu.computeFn({ in: { id: d.builtin.globalInvocationId }, workgroupSize: [64] })(
      ({ id }) => {
        "use gpu";
        const i = id.x;
        // TypeGPU promotes division to float. Truncate before computing any child index.
        const desk = d.u32(i / players);
        const s = d.u32(desk / voiceCount);
        const note = notes.$[desk];
        const prev = pathState.$[i];
        if (note.x === 0) {
          pathState.$[i] = d.vec4f(0);
          return;
        }
        const seed =
          d.f32(i % players) * 2.39 + d.f32(s) * 1.71 + note.x * 0.031 + articulations.$[desk];
        const fresh = note.z === 0 || prev.x === 0;
        const age = note.z;
        const bow = s < 4;
        const drift = std.sin(2.3 * age + seed) + 0.4 * std.sin(3.8 * age + seed * 2);
        const vibrato =
          std.sin((30 + 3 * std.sin(seed)) * age + seed + 0.42 * drift) *
          std.smoothstep(0.11, 0.62, age);
        const principal = i % players === 0;
        const spread = std.select(0.0016, 0.0034, bow);
        const scoop = std.exp(-age * 32) * (0.0025 + 0.002 * std.sin(seed));
        const offset =
          std.select(spread * std.sin(seed * 1.7), 0, principal) +
          vibrato * technique.$.x * std.select(0.0011, 0.0035, bow) +
          0.00063 * drift -
          scoop;
        const hz = note.x * (1 + offset);
        const pressure = std.clamp(
          0.37 * note.w +
            0.63 * control.$.x +
            std.select(0, technique.$.y, bow) +
            0.043 * drift +
            0.14 * std.exp(-age * 15),
          0.01,
          1,
        );
        const travel = rate / hz;
        const lag = d.u32(travel);
        const fraction = std.fract(travel);
        let cursor = d.u32(std.select(prev.z, 0, fresh));
        let phase = d.f32(
          std.select(
            prev.y,
            std.select(
              std.fract(seed * 0.391),
              std.fract(0.114 * d.f32(s) + 0.15 * std.sin(seed)),
              principal,
            ),
            fresh,
          ),
        );
        let loss = d.f32(std.select(prev.w, 0, fresh));
        // Fractional round-trip delay, with a low-pass reflection at the
        // boundary. Never read the previous note's wave on voice reuse.
        for (let t = d.u32(0); t < frames; t++) {
          const pos = (cursor + ring - lag) % ring;
          let returning = d.f32(0);
          if (age * rate + d.f32(t) > travel + 1) {
            returning = std.mix(
              waves.$[pos * paths + i],
              waves.$[((pos + ring - 1) % ring) * paths + i],
              fraction,
            );
          }
          loss += 0.68 * (returning - loss);
          const input = drive(d.f32(s), phase, pressure, loss);
          const wave = std.select(0.52 * input + 0.48 * loss, 0.48 * loss, note.y < 0);
          waves.$[cursor * paths + i] = wave;
          force.$[t * paths + i] = wave;
          phase = std.fract(phase + hz / rate);
          cursor = (cursor + 1) % ring;
        }
        pathState.$[i] = d.vec4f(hz, phase, d.f32(cursor), loss);
      },
    ),
  });
  // One complex pole per damped mode. Its two state coordinates are the
  // quadratures of the vibration. Apply the external force every sample.
  // Append section energies to the existing stereo readback, outside the PCM range.
  const stride = voiceCount * players * partials;
  const meter = root.createComputePipeline({
    compute: tgpu.computeFn({
      in: { id: d.builtin.globalInvocationId },
      workgroupSize: [sections.length],
    })(({ id }) => {
      "use gpu";
      let power = d.f32(0);
      for (let j = d.u32(0); j < stride; j++) {
        const m = modes.$[id.x * stride + j];
        power += (m.x * m.x + m.y * m.y) * m.z * m.z;
      }
      output.$[frames * 2 + id.x] = std.sqrt(power);
    }),
  });
  const resonate = root.createComputePipeline({
    compute: tgpu.computeFn({ in: { id: d.builtin.globalInvocationId }, workgroupSize: [64] })(
      ({ id }) => {
        "use gpu";
        const i = id.x;
        const path = d.u32(i / partials);
        const desk = d.u32(path / players);
        const section = d.u32(desk / voiceCount);
        const note = notes.$[desk];
        const h = d.f32((i % partials) + 1);
        const hz = pathState.$[path].x;
        const f = hz * h;
        if (hz === 0 || f > 20000) {
          pickup.$[i] = d.vec2f(0);
          modes.$[i] = d.vec4f(0);
          return;
        }
        const body = geometry.$[section];
        const prior = modes.$[i];
        const fresh = note.z === 0;
        const pressure = 0.34 * note.w + 0.66 * control.$.x;
        const stiffness = std.select(0, 0.0000012, section < 4);
        const angle = (tau * f * std.sqrt(1 + stiffness * (h * h - 1))) / rate;
        // Once the player stops, let the resonator ring freely. Higher
        // modes lose energy faster than the fundamental.
        const friction = std.select(
          29 + 0.013 * f + 0.0000004 * f * f,
          releaseRate(control.$.y) * (1 + technique.$.z * 2) + 0.002 * f,
          note.y < 0,
        );
        const radius = std.exp(-friction / rate);
        const c = std.cos(angle) * radius;
        const sn = std.sin(angle) * radius;
        const cutoff = (0.63 + 0.78 * pressure + control.$.w) * body.y * 2.3;
        const shape =
          (0.78 + 0.54 * peak(f, body.x, 3) + 1.12 * peak(f, body.y, 2.8)) /
          (1 + (f / cutoff) * (f / cutoff));
        const radiation =
          shape *
          std.select(1, 0.48, section === 6 && i % 2 === 1) *
          (1 - std.smoothstep(15500, 20000, f));
        const character =
          d.f32(path % players) * 1.73 +
          d.f32(section) * 2.47 +
          articulations.$[desk] +
          0.013 * note.x;
        const delay = (0.5 + 0.5 * std.sin(character)) * body.z * 0.55;
        const age = std.max(0, note.z + frames / rate - delay);
        const onset =
          1 - std.exp((-age * (0.58 + note.w * 1.28) * (1 + technique.$.z * 2.5)) / body.z);
        const swell =
          0.91 +
          0.065 * std.sin(age * 2.21 + character) +
          0.09 * std.sin(age * 1.4) +
          0.13 * std.exp(-age * 8);
        const edge = std.smoothstep(600, 2900, f);
        const color =
          1 +
          edge *
            (technique.$.z * 0.62 +
              0.15 * std.sin(3.17 * age + character) +
              0.65 * note.w * std.exp(-age * 18));

        const correction =
          calibration.$[section * (partials / 4) + d.u32((i % partials) / 4)][i % 4];
        const target =
          correction *
          0.092 *
          control.$.z *
          swell *
          color *
          std.select(0.72, 1.48, path % players === 0) *
          body.w *
          note.w *
          (0.38 + 0.85 * control.$.x) *
          onset *
          std.sqrt(radiation) *
          radiation;
        let gain = d.f32(std.select(prior.z, 0, fresh));
        const end = std.select(gain, gain + 0.24 * (target * note.y - gain), note.y >= 0);
        const slope = (end - gain) / frames;
        const pan =
          seats.$[section] +
          std.select((d.f32(path % players) - 2) * 0.36, 0, path % players === 0);
        pickup.$[i] = d.vec2f(std.sqrt(1 - pan), std.sqrt(1 + pan));
        let u = d.f32(std.select(prior.x, 0, fresh));
        let v = d.f32(std.select(prior.y, 0, fresh));
        for (let t = d.u32(0); t < frames; t++) {
          const next = c * u - sn * v + (1 - radius) * force.$[t * paths + path];
          v = sn * u + c * v;
          u = next;
          samples.$[t * orchestraModes + i] = u * gain;
          gain += slope;
        }
        modes.$[i] = d.vec4f(u, v, end, 0);
      },
    ),
  });

  let take = 0;
  const gestures = new Float32Array(desks);
  const inputs = Array.from({ length: desks }, () => d.vec4f(0));
  return (
    keys: d.v4f[],
    settings: {
      expression: Expression;
      mix: Mix;
      hall: number;
      pressure: number;
      damping: number;
    },
  ) => {
    const e = settings.expression;
    const families = [
      e.strings * Math.sqrt(1 - e.balance),
      e.winds,
      e.brass * Math.sqrt(1 + e.balance),
    ];
    const weights = gains(settings.mix).map((gain, i) => gain * families[Math.floor(i / 4)]);
    technique.write(d.vec4f(e.vibrato, e.bow, e.articulation, 0));
    const held = keys.filter((k) => k.y === 1).map((k) => k.x);
    const lowest = Math.min(...held);
    const highest = Math.max(...held);
    for (const [v, key] of keys.entries()) {
      if (key.z === 0 && key.y === 1) take = (take + 2.39996) % (2 * Math.PI);
      const midi = Math.round(69 + 12 * Math.log2(key.x / 440));
      for (const [s, weight] of weights.entries()) {
        const p = inputs[s * voiceCount + v];
        if (key.z === 0) gestures[s * voiceCount + v] = take;
        if (key.y === 0 || key.y === 3) {
          p.x = 0;
          continue;
        }
        const part = plays(settings.mix.parts[s].role, key.x, lowest, highest, held.length) ? 1 : 0;
        p.x = 440 * 2 ** ((register(midi, s) - 69) / 12);
        p.y = key.y === 1 ? weight * part * 0.71 : -1;
        p.z = key.z;
        p.w = key.w;
      }
    }
    articulations.write(gestures);
    notes.write(inputs);
    const { gain, tone, accent } = settings.expression;
    const pressure = Math.max(0, Math.min(1, settings.pressure + tone * 0.55 + accent * 0.2));
    control.write(
      d.vec4f(pressure, settings.damping, gain * (1 + 0.52 * accent), tone + 0.18 * accent),
    );
    excite.dispatchWorkgroups(paths / 64);
    resonate.dispatchWorkgroups(orchestraModes / 64);
    meter.dispatchWorkgroups(1);
    return render(e.hall ?? settings.hall, 1 - e.mute, levels);
  };
}
