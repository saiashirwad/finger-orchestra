import { HandLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url";

import { leftHandTracker } from "./left-hand.ts";

// Worker messages go only to the parent that constructed this worker.
const reply = self.postMessage.bind(self);
async function setup() {
  const tracker = await HandLandmarker.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    {
      baseOptions: { modelAssetPath: "/hand/hand.task" },
      runningMode: "VIDEO",
      numHands: 2,
      minTrackingConfidence: 0.55,
    },
  );
  const selectLeft = leftHandTracker();
  self.addEventListener("message", ({ data }: MessageEvent<ImageBitmap>) => {
    try {
      const now = performance.now();
      const result = tracker.detectForVideo(data, now);
      reply({ type: "hand", hand: selectLeft(result, now) });
    } catch (error) {
      console.error(error);
      reply({ type: "error" });
    } finally {
      data.close();
    }
  });
  reply({ type: "ready" });
}
void setup().catch((error) => {
  console.error(error);
  reply({ type: "error" });
});
