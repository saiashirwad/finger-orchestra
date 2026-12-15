import tgpu, { d, std } from "typegpu";

import { frames, rate, stereo } from "./stereo.ts";

const pi = Math.PI;
const harmonics = 64;
const branches = 8;
export const stringModes = 8 * harmonics * branches;
export const felt = { stiffness: 0.24, coupling: 0.36, body: 0.52, sustain: 0.68, damping: 0.54 };
export type Strings = typeof felt;
export function releaseRate(damping: number) {
  "use gpu";
  return 3.5 + 33 * damping * damping;
}

// Four normal modes of a unison string group, each with two polarizations.
// Frequencies are fixed for the life of a note unless a player changes a control.
export function stringFrequency(
  hz: number,
  h: number,
  branch: number,
  stiffness: number,
  coupling: number,
) {
  "use gpu";
  const k = 0.000018 * stiffness * stiffness;
  const base = hz * h * std.sqrt(1 + k * (h * h - 1));
  const group = std.floor(branch * 0.5);
  const split = std.select(std.select(-1, 1, group === 2), 0, group === 0);
  const polar = branch - 2 * group;
  const shift = std.min(0.00056 * base, 0.86) * coupling * (split + 0.28 * polar);
  return base + shift;
}
function band(f: number, center: number, width: number) {
  "use gpu";
  const u = (f - center) / width;
  return 1 / (1 + u * u);
}
// Strike and pickup positions weight the string's standing waves. A shorter
// hammer contact at high velocity excites more of the upper modes.
export function excitation(
  hz: number,
  h: number,
  position: number,
  hardness: number,
  velocity: number,
) {
  "use gpu";
  const contact = 0.065 + 0.217 * position;
  const k = pi * contact;
  const strike = std.sin(k * h) / (h * std.sin(k));
  const cutoff = 640 + hz * 1.1 + (740 + 4800 * hardness * hardness) * velocity;
  const u = (hz * h) / cutoff;
  return (velocity * strike * std.exp(-0.5 * u * u)) / std.pow(h, 0.81);
}
export function createStrings(root: Awaited<ReturnType<typeof tgpu.init>>) {
  const { render, samples, pickup } = stereo(root, stringModes);
  const notes = root.createReadonly(d.arrayOf(d.vec4f, 8));
  const material = root.createUniform(d.vec4f);
  const contact = root.createUniform(d.vec4f);
  const state = root.createMutable(d.arrayOf(d.vec4f, stringModes));
  const advance = root.createComputePipeline({
    compute: tgpu.computeFn({ in: { id: d.builtin.globalInvocationId }, workgroupSize: [64] })(
      ({ id }) => {
        "use gpu";
        const i = id.x;
        const note = notes.$[i / (harmonics * branches)];
        const last = state.$[i];
        if ((note.y === 0 || note.y === 3) && last.z === 0) {
          pickup.$[i] = d.vec2f(0, 0);
          return;
        }
        const h = d.f32(((i / branches) % harmonics) + 1);
        const branch = d.f32(i % branches);
        const group = d.f32((i % branches) / 2);
        const vertical = i % 2 === 0;
        const p = material.$;
        const q = contact.$;
        const f = stringFrequency(note.x, h, branch, p.x, p.y);
        const angle = (2 * pi * f) / rate;
        const weight = std.select(std.select(0.136, 0.074, group === 3), 0.654, group === 0);
        const pan = std.select(std.select(-0.67, 0.67, group === 2), 0, group === 0 || group === 3);
        pickup.$[i] = d.vec2f(std.sqrt(1 - pan), std.sqrt(1 + pan));
        const body =
          1 +
          p.z *
            (0.63 * band(f, 182, 51) +
              0.52 * band(f, 374, 89) +
              0.39 * band(f, 861, 178) +
              0.25 * band(f, 1620, 350) -
              0.24);
        const strength = excitation(note.x, h, q.x, q.y, note.w);
        // The short bright attack decays independently of the sustained string.
        const impact = 1 + note.w * std.smoothstep(1, 5, h) * std.exp(-note.z * 24) * 0.86;
        const target =
          impact *
          0.17 *
          strength *
          body *
          weight *
          std.select(0.205, 0.94, vertical) *
          (1 - std.smoothstep(14800, 19500, f));
        const loss =
          (0.34 + 0.00047 * f + 0.00000025 * f * f) *
          std.select(0.48, 1, vertical) *
          (1 + 0.21 * group);
        const decay = std.exp((-loss * frames) / rate);
        const sustain = p.w * p.w * std.exp(-0.00039 * f);
        // Store modal energy independently of pickup gain, so live controls
        // can change the timbre without re-striking the string.
        const fresh = note.z === 0 || last.w === 0;
        const previous = std.select(last.w, 1, fresh);
        let energy = d.f32(sustain + (previous - sustain) * decay);
        if (note.y !== 1) {
          energy = previous * std.exp((-(releaseRate(q.z) + loss) * frames) / rate);
          if (note.y === 0 || note.y === 3) energy = 0;
        }
        const old = note.z === 0 && std.abs(last.z) > 0.000001;
        const speed = std.select(angle, last.x, old);
        let phase = d.f32(last.y);
        if (fresh && !old) phase = std.select(0.46, 0, vertical);
        const c = std.cos(speed);
        const s = std.sin(speed);
        let re = d.f32(std.cos(phase));
        let im = d.f32(std.sin(phase));
        let gain = d.f32(last.z);
        const end = std.select(energy * target, 0, old);
        const slope = (end - gain) / frames;
        for (let t = d.u32(0); t < frames; t++) {
          samples.$[t * stringModes + i] = im * gain;
          const next = c * re - s * im;
          im = s * re + c * im;
          re = next;
          gain += slope;
        }
        const endPhase = std.select(
          std.fract((phase + speed * frames) / (2 * pi)) * 2 * pi,
          0,
          old,
        );
        state.$[i] = d.vec4f(angle, endPhase, end, energy);
      },
    ),
  });
  function block(keys: d.v4f[], p: Strings, position: number, hardness: number) {
    notes.write(keys);
    material.write(d.vec4f(p.stiffness, p.coupling, p.body, p.sustain));
    contact.write(d.vec4f(position, hardness, p.damping, 0));
    advance.dispatchWorkgroups(stringModes / 64);
    return render();
  }
  return block;
}
