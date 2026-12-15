import assert from "node:assert/strict";
import test from "node:test";

import { conductor, extension, neutral } from "../src/gesture.ts";
import { presets } from "../src/mappings.ts";

function hand(y: number, open = true) {
  const points = [{ x: 0.5, y: y + 0.25 }];
  for (let i = 0; i < 5; i++) {
    const x = 0.4 + 0.08 * (i - 1);
    for (let j = 0; j < 4; j++)
      points.push({ x: i === 0 ? 0.38 - (open ? 0.09 : 0) * j : x, y: y - (open ? 0.08 * j : 0) });
  }
  return points;
}

void test("section controls leave brightness, vibrato and overall gain alone", () => {
  const points = hand(0.5);
  const before = extension(points);
  points[8] = points[5];
  const after = extension(points);
  assert.ok(before[1] > 0.9);
  assert.equal(after[1], 0);
  assert.deepEqual(after.slice(2), before.slice(2));
  const raised = conductor().frame(hand(0.35), 1).controls;
  const closed = conductor().frame(hand(0.35, false), 1).controls;
  assert.equal(raised.gain, closed.gain);
  assert.equal(raised.tone, closed.tone);
  assert.equal(raised.vibrato, closed.vibrato);
  assert.deepEqual(Object.keys(raised), Object.keys(neutral));
});
void test("an upbeat arms a short accent, with no repeat on a stationary palm", () => {
  const g = conductor(presets.find((p) => p.name === "Conductor")!.routes);
  const low = g.frame(hand(0.78), 0);
  const high = g.frame(hand(0.24), 100);
  assert.ok(high.controls.gain > low.controls.gain);
  assert.equal(high.beat, false);
  const beat = g.frame(hand(0.72), 200);
  assert.ok(beat.beat);
  assert.equal(beat.controls.accent, 1);
  const held = g.frame(hand(0.72), 350);
  assert.ok(!held.beat && held.controls.accent < 0.4);
});
void test("brief occlusion holds expression and losing the hand restores neutral", () => {
  const g = conductor();
  const loud = g.frame(hand(0.2), 0);
  assert.deepEqual(g.frame([], 100).controls, loud.controls);
  assert.deepEqual(g.frame([], 240).controls, neutral);
  assert.equal(g.frame(hand(0.9), 500).beat, false);
  g.reset();
  assert.deepEqual(g.frame([], 501).controls, neutral);
});

void test("Fingertips maps just three gauges and changes volume without downbeat accents", () => {
  const g = conductor();
  const low = g.frame(hand(0.75), 0);
  const high = g.frame(hand(0.28), 100);
  assert.ok(high.controls.gain > low.controls.gain);
  assert.equal(g.frame(hand(0.75), 200).controls.accent, 0);
  assert.deepEqual(
    high.tips.map((t) => t.map((r) => r.target)),
    [[], ["strings"], ["winds"], ["brass"], []],
  );
});
const families = ["strings", "winds", "brass"] as const;
for (const [i, family] of families.entries()) {
  void test("curling one finger isolates " + family, () => {
    const g = conductor();
    const points = hand(0.5);
    const open = g.frame(points, 0);
    const tip = 8 + i * 4;
    points[tip] = points[tip - 3];
    const curled = g.frame(points, 120);
    assert.equal(open.controls[family], 1);
    assert.ok(curled.controls[family] < 0.2);
    for (const other of families)
      if (other !== family) assert.equal(curled.controls[other], open.controls[other]);
    assert.equal(curled.controls.gain, open.controls.gain);
    assert.deepEqual(curled.tips[i + 1], [{ target: family, value: curled.controls[family] }]);
  });
}
