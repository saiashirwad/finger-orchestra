import type { Instrument } from "./instrument.ts";
import { frames, rate } from "./stereo.ts";

export type Playback = {
  start(note: number, velocity: number): (fast?: boolean) => void;
  unlock(): AudioContext;
  volume(value: number): void;
};

export function playback(
  instrument: Instrument,
  onAudio: (pcm: Float32Array) => void,
  fail: (e: unknown) => void,
): Playback {
  let context: AudioContext | undefined;
  let gain: GainNode | undefined;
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
    if (context && gain) gain.gain.setTargetAtTime(value, context.currentTime, 0.015);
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
        source.connect(gain!);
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
