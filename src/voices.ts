import { d } from "typegpu";

import { releaseRate } from "./silkwood.ts";
import { frames, rate } from "./stereo.ts";
export const voiceCount = 8;
const dt = frames / rate;
export function bank() {
  const notes = Array.from({ length: voiceCount }, () => ({
    hz: 0,
    velocity: 0,
    age: 0,
    held: false,
    remaining: 0,
    serial: 0,
  }));
  let serial = 0;
  function start(note: number, velocity: number) {
    const slot = notes.reduce((a, b) => {
      if (a.held !== b.held) return a.held ? b : a;
      if (!a.held && a.remaining !== b.remaining) return a.remaining < b.remaining ? a : b;
      return a.serial <= b.serial ? a : b;
    });
    const id = ++serial;
    Object.assign(slot, {
      hz: 440 * 2 ** ((note - 69) / 12),
      velocity,
      age: 0,
      remaining: 0,
      held: true,
      serial: id,
    });
    return (fast = false) => {
      if (slot.serial === id) {
        slot.held = false;
        if (fast) slot.velocity = 0;
      }
    };
  }
  // Gate values are shared with the GPU kernel. Even a tap shorter than
  // one audio block gets an initial strike before release.
  function advance(damping: number) {
    return notes.map((v) => {
      const on = v.held || v.age === 0;
      // Only note events and a voice retirement deadline run on the host.
      let gate = 0;
      if (v.hz && !v.velocity) gate = 3;
      else if (v.velocity && on) gate = 1;
      else if (v.remaining > 0) gate = 2;
      if (gate === 1) v.remaining = 1;
      else if (gate === 3) v.remaining = 0;
      else v.remaining = Math.max(0, v.remaining - (dt * releaseRate(damping)) / 10);
      const data = d.vec4f(v.hz, gate, v.age, v.velocity);
      v.age += dt;
      return data;
    });
  }
  return {
    start,
    advance,
    active: () => notes.some((v) => v.held || v.remaining > 0 || (!v.age && v.velocity > 0)),
  };
}
