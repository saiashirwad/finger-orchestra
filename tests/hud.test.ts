import assert from "node:assert/strict";
import test from "node:test";

import { project } from "../src/hud.ts";

void test("mirrored camera landmarks follow the cover crop in portrait and landscape", () => {
  assert.deepEqual(project({ x: 0.75, y: 0.25 }, 800, 400, 640, 480), { x: 200, y: 50 });
  assert.deepEqual(project({ x: 0.625, y: 0.25 }, 400, 800, 1280, 800), { x: 40, y: 200 });
});
