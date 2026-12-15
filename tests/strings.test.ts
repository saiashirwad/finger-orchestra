import assert from "node:assert/strict";
import { test } from "node:test";

import { releaseRate } from "../src/dsp.ts";
import { excitation, stringFrequency } from "../src/strings.ts";
import { bank } from "../src/voices.ts";

void test("the central string stays in tune and only upper harmonics stretch", () => {
  assert.equal(stringFrequency(220, 1, 0, 1, 1), 220);
  assert.equal(stringFrequency(220, 6, 0, 0, 1), 1320);
  assert.ok(stringFrequency(220, 6, 0, 1, 1) > 1320);
  for (let branch = 0; branch < 8; branch++) {
    const f = stringFrequency(220, 1, branch, 1, 1);
    assert.ok(Math.abs(1200 * Math.log2(f / 220)) < 1.3);
    assert.equal(stringFrequency(220, 1, branch, 1, 0), 220);
  }
});
const color = (felt: number, velocity: number) =>
  Math.abs(excitation(220, 6, 0.1, felt, velocity) / excitation(220, 1, 0.1, felt, velocity));
void test("firmer felt and stronger strikes excite proportionally more high harmonics", () => {
  assert.ok(color(0.9, 0.8) > color(0.1, 0.8));
  assert.ok(color(0.5, 1) > color(0.5, 0.3));
});
void test("the strings engine sends a strike, a held key and a damped release to the GPU", () => {
  const notes = bank();
  const release = notes.start(57, 0.75);
  const [first] = notes.advance(0.54);
  assert.equal(first.z, 0);
  assert.equal(first.y, 1);
  assert.ok(notes.advance(0.54)[0].z > 0);
  release();
  assert.equal(notes.advance(0.54)[0].y, 2);
  assert.ok(releaseRate(1) > releaseRate(0));
  for (let i = 0; i < 100; i++) notes.advance(0.54);
  assert.equal(notes.active(), false);
});
void test("a stolen voice ignores its previous release callback", () => {
  const notes = bank();
  const stop = notes.start(48, 0.8);
  for (let n = 49; n <= 56; n++) notes.start(n, 0.8);
  stop(true);
  assert.equal(notes.advance(0.4).filter((note) => note.y === 1).length, 8);
});
void test("a short tap gets a strike block and retires after release", () => {
  const notes = bank();
  notes.start(57, 0.7)();
  assert.equal(notes.advance(0.4)[0].y, 1);
  assert.equal(notes.advance(0.4)[0].y, 2);
  for (let i = 0; i < 200; i++) notes.advance(0.4);
  assert.equal(notes.active(), false);
});
