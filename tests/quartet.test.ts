import assert from "node:assert/strict";
import { test } from "node:test";

import { d } from "typegpu";

import { balance, chairs, bow } from "../src/quartet.ts";

void test("the four compass points isolate the players, center blends equally", () => {
  assert.deepEqual(balance(0, 0), [0.25, 0.25, 0.25, 0.25]);
  for (const [i, [x, y]] of [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ].entries()) {
    assert.deepEqual(
      balance(x, y),
      chairs.map((_, k) => Number(k === i)),
    );
  }
  assert.deepEqual(balance(-0.75, 0.75), [0.5, 0, 0, 0.5]);
});
void test("the whole field keeps constant summed squared gains", () => {
  for (let x = -20; x <= 20; x++)
    for (let y = -20; y <= 20; y++) {
      const weights = balance(x / 20, y / 20);
      assert.ok(weights.every((v) => v >= 0 && v <= 1));
      assert.ok(Math.abs(weights.reduce((a, b) => a + b, 0) - 1) < 1e-8);
    }
});
void test("registers are octave-related and the bowed voices release", () => {
  for (const c of chairs) {
    const mode = (gate: number, previous: number) =>
      bow(
        d.vec4f(220, gate, 1, 0.8),
        1,
        true,
        d.vec4f(c.register, c.air, c.wood, c.bridge),
        d.vec4f(c.rise, c.pan, 1, 0),
        d.vec4f(0.24, 0.36, 0.52, 0.68),
        0.55,
        previous,
        14,
      );
    const held = mode(1, 0);
    assert.ok(Math.abs(held.x / (220 * c.register) - 1) < 0.002);
    assert.ok(held.y > 0);
    assert.ok(mode(2, held.w).y < held.y);
    assert.equal(mode(3, held.w).y, 0);
  }
});
