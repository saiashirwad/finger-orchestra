import tgpu from "typegpu";

import { neutral } from "./mappings.ts";
import { createOrchestra } from "./orchestra.ts";
import { createStrings, felt } from "./silkwood.ts";
import { newMix } from "./stage.ts";
import { frames, rate } from "./stereo.ts";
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

export async function createInstrument() {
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

export function playback(
  instrument: Awaited<ReturnType<typeof createInstrument>>,
  onAudio: (pcm: Float32Array) => void,
  fail: (e: unknown) => void,
) {
  let context: AudioContext | undefined;
  let gain: GainNode;
  let running = false;
  function unlock() {
    if (!context) {
      context = new AudioContext({ sampleRate: rate, latencyHint: "interactive" });
      gain = context.createGain();
      gain.gain.value = instrument.settings.volume;
      gain.connect(context.destination);
    }
    if (context.state === "suspended") void context.resume().catch(fail);
    return context;
  }
  function volume(value: number) {
    instrument.settings.volume = value;
    if (context) gain.gain.setTargetAtTime(value, context.currentTime, 0.015);
  }
  async function play(audio: AudioContext) {
    running = true;
    let next = 0;
    try {
      do {
        if (next > audio.currentTime + 0.033 || audio.state === "suspended") {
          await new Promise((resolve) => setTimeout(resolve, audio.state === "suspended" ? 50 : 4));
          continue;
        }
        const pcm = await instrument.render();
        const buffer = audio.createBuffer(2, frames, rate);
        buffer.copyToChannel(pcm.subarray(0, frames), 0);
        buffer.copyToChannel(pcm.subarray(frames), 1);
        const source = audio.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        if (next <= audio.currentTime) next = audio.currentTime + 0.012;
        source.start(next);
        next += frames / rate;
        onAudio(pcm);
      } while (instrument.active());
    } finally {
      running = false;
    }
  }
  function start(note: number, velocity: number) {
    const audio = context ?? unlock();
    const end = instrument.start(note, velocity);
    if (!running) void play(audio).catch(fail);
    return end;
  }
  return { start, unlock, volume };
}
