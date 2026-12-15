import assert from "node:assert/strict";
import { test } from "node:test";

import { computerKey, performanceKeys } from "../src/input.ts";

function setup() {
  const starts: number[][] = [];
  const ends: number[] = [];
  const keys = performanceKeys(
    (note, velocity) => {
      starts.push([note, velocity]);
      return () => {
        ends.push(note);
      };
    },
    () => {},
  );
  return { keys, starts, ends, send: (...data: number[]) => keys.midi(Uint8Array.from(data)) };
}

void test("physical key positions work with Shift and alternate layouts", () => {
  assert.equal(computerKey({ code: "KeyZ", key: "y" }), 0);
  assert.equal(computerKey({ code: "KeyQ", key: "Q" }), 12);
  assert.equal(computerKey({ code: "Digit2", key: "@" }), 13);
  assert.equal(computerKey({ code: "KeyI", key: "i" }), 24);
  assert.equal(computerKey({ code: "Tab", key: "Tab" }), -1);
});
void test("MIDI and computer notes release independently at the same pitch", () => {
  const { keys, starts, ends, send } = setup();
  keys.press("computer:12", 60);
  send(0x90, 60, 83);
  send(0x90, 64, 127);
  assert.deepEqual(starts, [
    [60, 1],
    [60, 83 / 127],
    [64, 1],
  ]);
  send(0x90, 60, 0);
  send(0x80, 64, 50);
  assert.deepEqual(ends, [60, 64]);
  assert.deepEqual([...keys.sounding()], [60]);
  keys.lift("computer:12");
  assert.equal(keys.sounding().size, 0);
});
void test("sustain is channel-specific and respects the panel hold switch", () => {
  const { keys, ends, send } = setup();
  send(0xb2, 64, 127);
  send(0x92, 42, 100);
  send(0x91, 88, 90);
  send(0x82, 42, 0);
  send(0x81, 88, 0);
  assert.deepEqual(ends, [88]);
  keys.toggleHold();
  send(0xb2, 64, 0);
  assert.deepEqual(ends, [88]);
  keys.toggleHold();
  assert.deepEqual(ends, [88, 42]);
});
void test("retrigger, panic and unplug release MIDI voices without stopping the computer", () => {
  const { keys, ends, send } = setup();
  keys.press("computer:1", 49);
  send(0x90, 60, 120);
  send(0x90, 60, 110);
  send(0x91, 33, 54);
  send(0xb0, 123, 0);
  assert.deepEqual(ends, [60, 60]);
  keys.clear("midi:");
  assert.deepEqual(ends, [60, 60, 33]);
  assert.deepEqual([...keys.sounding()], [49]);
});
