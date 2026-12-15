import assert from "node:assert/strict";
import test from "node:test";

import { conductor } from "../src/gesture.ts";
import { leftHandTracker } from "../src/left-hand.ts";
import { neutral } from "../src/mappings.ts";

function detection(...hands: [string, number, number?][]) {
  return {
    landmarks: hands.map(([, x]) => Array.from({ length: 21 }, () => ({ x, y: 0.25 }))),
    handedness: hands.map(([categoryName, , score = 0.98]) => [{ categoryName, score }]),
  };
}
void test("right hand alone never conducts on either side of the frame", () => {
  const select = leftHandTracker();
  for (let i = 0; i < 25; i++) assert.deepEqual(select(detection(["Right", i / 25]), i * 33), []);
});
void test("left stays selected across a crossing and detection order changes", () => {
  const select = leftHandTracker();
  for (let i = 0; i <= 10; i++) {
    const x = 0.8 - 0.06 * i;
    const data =
      i % 2 ? detection(["Left", x], ["Right", 1 - x]) : detection(["Right", 1 - x], ["Left", x]);
    const selected = select(data, i * 33);
    if (i < 2) assert.deepEqual(selected, []);
    else assert.equal(selected, data.landmarks[i % 2 ? 0 : 1]);
  }
});
void test("weak, ambiguous or suddenly displaced detections cannot take over", () => {
  const select = leftHandTracker();
  const left = detection(["Left", 0.8]);
  select(left, 0);
  select(left, 33);
  assert.equal(select(left, 66).length, 21);
  assert.deepEqual(select(detection(["Left", 0.1]), 99), []);
  assert.deepEqual(select(detection(["Left", 0.8], ["Left", 0.1]), 132), []);
  assert.deepEqual(select(detection(["Left", 0.8, 0.6]), 165), []);
  assert.deepEqual(select(left, 198), []);
  assert.deepEqual(select(detection(["Right", 0.8]), 231), []);
});
void test("when the left hand leaves, keyboard movement lets expression return to neutral", () => {
  const select = leftHandTracker(),
    gesture = conductor();
  const left = detection(["Left", 0.45]);
  for (const now of [0, 33, 66]) gesture.frame(select(left, now), now);
  const right = detection(["Right", 0.5]);
  assert.equal(gesture.frame(select(right, 100), 100).tracking, true);
  assert.deepEqual(gesture.frame(select(right, 300), 300).controls, neutral);
});
