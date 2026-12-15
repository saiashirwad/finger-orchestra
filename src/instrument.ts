import tgpu from "typegpu";

import type { Root } from "./gpu.ts";
import { neutral } from "./mappings.ts";
import { createOrchestra } from "./orchestra.ts";
import { newMix } from "./stage.ts";
import { frames, rate } from "./stereo.ts";
import { bank } from "./voices.ts";

function initialSettings() {
  return {
    pressure: 0.55,
    volume: 0.62,
    hall: 0.38,
    damping: 0.54,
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
};

export async function createInstrument(): Promise<Instrument> {
  const root = await tgpu.init();
  const settings = initialSettings();
  const levels = new Float32Array(settings.mix.parts.length);
  const orchestra = createOrchestra(root, levels);
  const voices = bank();
  let tail = 0;
  function render() {
    const keys = voices.advance(settings.damping);
    tail =
      voices.active() && (settings.expression.hall ?? settings.hall) > 0
        ? Math.ceil((rate * 1.4) / frames)
        : Math.max(0, tail - 1);
    return orchestra(keys, settings);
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
  };
}
