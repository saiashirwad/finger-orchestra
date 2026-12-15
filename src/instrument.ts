import tgpu from "typegpu";

import type { Root } from "./gpu.ts";
import { neutral } from "./mappings.ts";
import { createOrchestra } from "./orchestra.ts";
import { newMix } from "./stage.ts";
import { frames, rate } from "./stereo.ts";
import { createStrings, felt } from "./strings.ts";
import { bank } from "./voices.ts";

function initialSettings() {
  return {
    ...felt,
    bowed: true,
    orchestra: true,
    x: 0,
    y: 0,
    pressure: 0.55,
    position: 0.34,
    hardness: 0.46,
    volume: 0.62,
    hall: 0.38,
    mix: newMix(),
    expression: { ...neutral },
  };
}
export type Parameters = ReturnType<typeof initialSettings>;
export type Instrument = {
  settings: Parameters;
  levels: Float32Array;
  root: Root;
  start(note: number, velocity: number): (fast?: boolean) => void;
  active(): boolean;
  render(): Promise<Float32Array<ArrayBuffer>>;
  destroy(): void;
};

export async function createInstrument(): Promise<Instrument> {
  const root = await tgpu.init();
  const settings = initialSettings();
  const levels = new Float32Array(settings.mix.parts.length);
  const orchestra = createOrchestra(root, levels);
  let strings: ReturnType<typeof createStrings> | undefined;
  const voices = bank();
  let tail = 0;
  function render() {
    const keys = voices.advance(settings.damping);
    if (settings.orchestra) {
      tail =
        voices.active() && (settings.expression.hall ?? settings.hall) > 0
          ? Math.ceil((rate * 1.4) / frames)
          : Math.max(0, tail - 1);
      return orchestra(keys, settings);
    }
    tail = 0;
    strings ??= createStrings(root);
    return strings(
      keys,
      settings,
      settings.position,
      settings.hardness,
      settings.bowed ? settings : undefined,
    );
  }
  // Warm up the pipelines without creating an audio context or sounding a note.
  await render();
  return {
    settings,
    levels,
    root,
    start: voices.start,
    active: () => voices.active() || tail > 0,
    render,
    destroy: () => root.destroy(),
  };
}
