import tgpu, { d, std } from "typegpu";
export const rate = 48000;
export const frames = 512;
const chunk = 64;
export function stereo(root: Awaited<ReturnType<typeof tgpu.init>>, modeCount: number) {
  const groups = modeCount / chunk;
  const pickup = root.createMutable(d.arrayOf(d.vec2f, modeCount));
  const samples = root.createMutable(d.arrayOf(d.f32, modeCount * frames));
  const sums = root.createMutable(d.arrayOf(d.vec2f, groups * frames));
  const output = root.createMutable(d.arrayOf(d.f32, 2 * frames));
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
        output.$[id.x] = std.tanh(1.65 * left);
        output.$[id.x + frames] = std.tanh(1.65 * right);
      },
    ),
  });
  async function render() {
    collect.dispatchWorkgroups(groups / 64, frames);
    mix.dispatchWorkgroups(frames / 64);
    return Float32Array.from(await output.read());
  }
  return { render, samples, pickup };
}
