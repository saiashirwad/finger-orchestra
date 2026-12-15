import assert from "node:assert/strict";
import test from "node:test";

import { newMix, plays, gains, register, sections } from "../src/stage.ts";

void test("each desk and family is independent, including multi-solo and mute", () => {
  const m = newMix();
  const before = gains(m);
  m.groups[2] = 0;
  assert.deepEqual(gains(m).slice(0, 8), before.slice(0, 8));
  assert.deepEqual(gains(m).slice(8), [0, 0, 0, 0]);
  m.parts[1].solo = m.parts[3].solo = true;
  assert.deepEqual(gains(m).filter(Boolean), [before[1], before[3]]);
  m.parts[1].mute = true;
  assert.deepEqual(gains(m).filter(Boolean), [before[3]]);
});
void test("a part can play the full chord, melody, bass, or interior", () => {
  const notes = [220, 330, 440, 550];
  for (const [role, expected] of [
    ["Chord", notes],
    ["Top", [550]],
    ["Bass", [220]],
    ["Inner", [330, 440]],
  ] as const) {
    assert.deepEqual(
      notes.filter((hz) => plays(role, hz, 220, 550, 4)),
      expected,
    );
    assert.ok(plays(role, 220, 220, 220, 1));
  }
});
void test("each key stays in range without changing pitch class", () => {
  for (const [i, s] of sections.entries()) {
    for (let key = 0; key < 128; key++) {
      const pitch = register(key, i);
      assert.ok(pitch >= s.low && pitch <= s.high);
      assert.equal(Math.abs(pitch - key) % 12, 0);
    }
  }
});

import { drive, orchestraModes } from "../src/orchestra.ts";
import { harmonicNumber, stringModes } from "../src/silkwood.ts";

void test("each group of eight string branches shares an integer harmonic", () => {
  for (let i = 0; i < stringModes; i++)
    assert.equal(harmonicNumber(i), (Math.floor(i / 8) % 64) + 1);
});

void test("physical drivers respond to their returning wave and remain bounded", () => {
  assert.equal(orchestraModes, 12288);
  for (const s of sections.keys()) {
    assert.notEqual(drive(s, 0.18, 0.7, -0.4), drive(s, 0.18, 0.7, 0.4));
    let wave = 0;
    for (let t = 0; t < 4096; t++) {
      wave = 0.52 * drive(s, (t % 128) / 128, (t % 512) / 511, wave) + 0.48 * wave;
      assert.ok(Number.isFinite(wave) && Math.abs(wave) < 3);
    }
  }
});

import { radiationGains } from "../src/radiation.ts";

void test("every desk has a bounded calibration for each resonant mode", () => {
  assert.equal(radiationGains.length, sections.length);
  for (const row of radiationGains) {
    assert.equal(row.length, 32);
    assert.ok(row.every((v) => v > 0 && Number.isFinite(v) && v < 16));
  }
});
