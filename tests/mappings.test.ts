import assert from "node:assert/strict";
import test from "node:test";

import { conductor } from "../src/gesture.ts";
import {
  mapper,
  neutral,
  parseRoutes,
  presets,
  route,
  sourceKeys,
  type Signals,
} from "../src/mappings.ts";

const signals: Signals = {
  thumb: 0,
  index: 1,
  middle: 0.7,
  ring: 0.3,
  pinky: 0.2,
  height: 0.75,
  position: 0,
  openness: 0.5,
  pinch: 1,
  roll: 0.5,
  distance: 1,
  speed: 0.3,
  downbeat: 0,
  fist: 0,
};
void test("all defaults and presets round trip, invalid settings are rejected", () => {
  assert.deepEqual(
    new Set(presets.flatMap((p) => p.routes.map((r) => r.source))),
    new Set(sourceKeys),
  );
  for (const p of presets)
    assert.deepEqual(parseRoutes(JSON.parse(JSON.stringify(p.routes))), p.routes);
  const r = route("height", "gain");
  for (const bad of [
    { min: 101 },
    { sensitivity: 0 },
    { smoothing: -10 },
    { max: NaN },
    { target: "play" },
    { source: "unknown" },
  ])
    assert.equal(parseRoutes([{ ...r, ...bad }]), undefined);
  assert.equal(parseRoutes([r, r]), undefined);
});
void test("one input can drive multiple outputs and shared destinations are averaged", () => {
  const map = mapper().map;
  const out = map(signals, presets.find((p) => p.name === "Crescendo")!.routes, 10);
  assert.equal(out.brass, 0.75);
  assert.ok(out.tone > 0 && out.gain > 0.9);
  const shared = map(signals, [route("height", "winds"), route("position", "winds")], 10);
  assert.equal(shared.winds, 0.375);
  assert.deepEqual(map(signals, [], 10), neutral);
});
void test("range, inversion, sensitivity and time-based smoothing apply independently", () => {
  const m = mapper();
  const r = { ...route("height", "hall", 20, 80), invert: true, sensitivity: 200, smoothing: 100 };
  assert.equal(m.map(signals, [r], 0).hall, 0.2375);
  const next = { ...signals, height: 0 };
  const hall = m.map(next, [r], 100).hall!;
  assert.ok(Math.abs(hall - (0.8 - 0.5625 / Math.E)) < 1e-6);
  m.reset();
  assert.equal(m.map(next, [r], 1).hall, 0.8);
});
void test("a confirmed fist mutes, reopening restores sound, tracking loss resets every mapping", () => {
  const points = Array.from({ length: 21 }, (_, i) => ({ x: 0.4 + i * 0.01, y: 0.5, z: 0 }));
  points[0].y = 0.72;
  for (const tip of [8, 12, 16, 20]) points[tip].y = 0.59;
  points[4].x = 0.48;
  points[5].z = -0.05;
  const g = conductor();
  assert.equal(g.frame(points, 0).controls.mute, 0);
  assert.equal(g.frame(points, 90).controls.mute, 0);
  const held = g.frame(points, 140);
  assert.equal(held.controls.mute, 1);
  assert.equal(held.controls.bow, neutral.bow);
  points[8].y = 0.25;
  assert.equal(g.frame(points, 170).controls.mute, 0);
  assert.deepEqual(g.frame([], 450).controls, neutral);
});
