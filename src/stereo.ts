import tgpu, { d, std } from "typegpu";

import type { Root } from "./gpu.ts";

export const rate = 48000;
export const frames = 512;
export const meterOffset = 2 * frames;
const chunk = 64;

export function stereo(
  root: Root,
  modeCount: number,
  { meters = 0, reverb = true }: { meters?: number; reverb?: boolean } = {},
) {
  const groups = modeCount / chunk;
  const pickup = root.createMutable(d.arrayOf(d.vec2f, modeCount));
  const samples = root.createMutable(d.arrayOf(d.f32, modeCount * frames));
  const sums = root.createMutable(d.arrayOf(d.vec2f, groups * frames));
  const readback = root.createMutable(d.arrayOf(d.f32, meterOffset + meters));
  const collect = root.createComputePipeline({
    compute: tgpu.computeFn({ in: { id: d.builtin.globalInvocationId }, workgroupSize: [64] })(
      ({ id }) => {
        "use gpu";
        let left = d.f32(0);
        let right = d.f32(0);
        for (let j = d.u32(0); j < chunk; j++) {
          const i = id.x + j * groups;
          const value = samples.$[id.y * modeCount + i];
          left += value * pickup.$[i].x;
          right += value * pickup.$[i].y;
        }
        sums.$[id.y * groups + id.x] = d.vec2f(left, right);
      },
    ),
  });
  const mix = root.createComputePipeline({
    compute: tgpu.computeFn({ in: { id: d.builtin.globalInvocationId }, workgroupSize: [64] })(
      ({ id }) => {
        "use gpu";
        let left = d.f32(0);
        let right = d.f32(0);
        for (let j = d.u32(0); j < groups; j++) {
          const pair = sums.$[id.x * groups + j];
          left += pair.x;
          right += pair.y;
        }
        readback.$[id.x] = std.tanh(1.65 * left);
        readback.$[id.x + frames] = std.tanh(1.65 * right);
      },
    ),
  });
  let processReverb: ((hall: number, level: number) => void) | undefined;
  if (reverb) {
    // Eight unequal paths with an orthogonal scattering junction. Each delay
    // exceeds a render block, so all frames can read the previous echoes in parallel.
    const size = 4096;
    const delays = root.createReadonly(
      d.arrayOf(d.u32, 8),
      [853, 1097, 1327, 1601, 1867, 2161, 2477, 2833],
    );
    const memory = root.createMutable(d.arrayOf(d.f32, size * 8));
    const room = root.createUniform(d.vec4f);
    const reflect = root.createComputePipeline({
      compute: tgpu.computeFn({ in: { id: d.builtin.globalInvocationId }, workgroupSize: [64] })(
        ({ id }) => {
          "use gpu";
          const now = d.u32(room.$.x) + id.x;
          const l = readback.$[id.x];
          const r = readback.$[id.x + frames];
          let total = d.f32(0);
          let a = d.f32(0);
          let b = d.f32(0);
          for (let j = d.u32(0); j < 8; j++) {
            const pos = now + size - delays.$[j];
            const echo =
              0.66 * memory.$[j * size + (pos % size)] +
              0.34 * memory.$[j * size + ((pos - 1) % size)];
            total += echo;
            a += std.select(-echo, echo, j % 4 < 2);
            b += std.select(-echo, echo, j < 4);
          }
          for (let j = d.u32(0); j < 8; j++) {
            const pos = now + size - delays.$[j];
            const echo =
              0.66 * memory.$[j * size + (pos % size)] +
              0.34 * memory.$[j * size + ((pos - 1) % size)];
            const input = std.select(l, r, j % 2 === 0);
            memory.$[j * size + (now % size)] = input * 0.32 + 0.81 * (echo - 0.25 * total);
          }
          const wet = room.$.y;
          const level = std.mix(room.$.z, room.$.w, d.f32(id.x) / frames);
          readback.$[id.x] = level * std.tanh(l * (1 - 0.32 * wet) + 0.72 * wet * a);
          readback.$[id.x + frames] = level * std.tanh(r * (1 - 0.32 * wet) + 0.72 * wet * b);
        },
      ),
    });
    let cursor = 0;
    let previousLevel = 1;
    processReverb = (hall, level) => {
      room.write(d.vec4f(cursor, hall, previousLevel, level));
      previousLevel = level;
      reflect.dispatchWorkgroups(frames / 64);
      cursor = (cursor + frames) % size;
    };
  }
  async function render(hall?: number, level = 1, levels?: Float32Array) {
    collect.dispatchWorkgroups(groups / 64, frames);
    mix.dispatchWorkgroups(frames / 64);
    if (hall !== undefined) processReverb?.(hall, level);
    const block = Float32Array.from(await readback.read());
    if (levels) levels.set(block.subarray(meterOffset));
    return block.subarray(0, meterOffset);
  }
  return { render, samples, pickup, readback };
}
