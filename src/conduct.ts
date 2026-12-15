import { conductor, type Point } from "./gesture.ts";
import { hud } from "./hud.ts";
import type { createInstrument } from "./instrument.ts";
import { light } from "./light.ts";
import { mappingPanel } from "./mapping-panel.ts";

const byId = (id: string) => document.getElementById(id)!;
export function mountConductor(
  model: Pick<
    Awaited<ReturnType<typeof createInstrument>>,
    "root" | "settings" | "levels" | "active"
  >,
  unlock: () => void,
) {
  const area = byId("conduct");
  const camera = document.querySelector<HTMLButtonElement>("#camera")!;
  const status = byId("tracking");
  const video = document.querySelector("video")!;
  const overlay = document.querySelector<HTMLCanvasElement>("#skeleton")!;
  const field = document.querySelector<HTMLCanvasElement>("#light")!;
  const paint = hud(overlay, video);
  const mappings = mappingPanel();
  const gesture = conductor(mappings.routes);
  function action(label: string, active = false) {
    camera.title = label;
    camera.setAttribute("aria-label", label);
    camera.setAttribute("aria-pressed", String(active));
  }
  let state = gesture.frame([], 0);
  let hand: Point[] = [];
  let stream: MediaStream | undefined;
  let worker: Worker | undefined;
  let ready = false,
    busy = false,
    enabled = false;
  let lastFrame = -1,
    lastResult = 0,
    request = 0,
    generation = 0;

  let draw: ReturnType<typeof light> | undefined;
  function update(points: Point[], now: number) {
    hand = points;
    state = gesture.frame(hand, now);
    mappings.update(state.signals);

    model.settings.expression = state.controls;
  }
  function stop(message = "") {
    generation++;

    enabled = ready = busy = false;
    lastFrame = -1;
    gesture.reset();
    worker?.terminate();
    worker = undefined;
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
    video.srcObject = null;
    byId("monitor").hidden = true;
    status.textContent = message;
    action("Enable camera");
    update([], performance.now());
  }
  async function start() {
    if (enabled) {
      stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      stop("Camera needs HTTPS or localhost");
      return;
    }
    const session = ++generation;
    enabled = true;

    unlock();
    status.textContent = "";
    action("Cancel camera request");
    try {
      const input = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (session !== generation) {
        input.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = input;
      const track = input.getVideoTracks()[0];
      track.addEventListener("ended", () => {
        if (session === generation) stop("Camera disconnected");
      });
      video.srcObject = input;
      await video.play();
      if (session !== generation) return;

      byId("monitor").hidden = false;
      action("Stop camera", true);
      worker = new Worker(new URL("./hand.worker.ts", import.meta.url), { type: "module" });
      worker.addEventListener("error", () => {
        if (session === generation) stop("Tracker unavailable. Retry camera.");
      });
      worker.addEventListener(
        "message",
        ({ data }: { data: { hand?: Point[]; error?: boolean; ready?: boolean } }) => {
          if (session !== generation) return;
          if (data.error) {
            stop("Tracker unavailable. Retry camera.");
            return;
          }
          ready = true;
          busy = false;
          lastResult = performance.now();
          update(data.hand ?? [], lastResult);
        },
      );
    } catch (error) {
      if (session === generation)
        stop(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "Allow camera access to conduct"
            : "Camera unavailable",
        );
    }
  }
  function animate(now: number) {
    if (area.hidden) return;
    if (ready && !busy && video.readyState >= 2 && video.currentTime !== lastFrame) {
      lastFrame = video.currentTime;
      busy = true;
      const session = generation;
      void createImageBitmap(video, {
        resizeWidth: 640,
        resizeHeight: Math.round((640 * video.videoHeight) / video.videoWidth),
      })
        .then((bitmap) => {
          if (session !== generation || !worker) {
            bitmap.close();
            return;
          }
          worker.postMessage(bitmap, [bitmap]);
        })
        .catch(() => {
          if (session === generation) stop("Camera interrupted");
        });
    }
    if (ready && now - lastResult > 350 && state.tracking) update([], now);
    const desks = draw?.(now, model.levels, model.active() && !state.controls.mute);
    if (desks) paint(now, hand, state, desks);

    request = requestAnimationFrame(animate);
  }
  function show(visible: boolean) {
    cancelAnimationFrame(request);
    area.hidden = !visible;
    if (!visible) {
      mappings.close();
      stop();
      return;
    }
    draw ??= light(model.root, field);
    update([], performance.now());
    request = requestAnimationFrame(animate);
  }
  camera.addEventListener("click", () => void start());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && enabled) stop();
  });
  window.addEventListener("pagehide", () => stop());
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && enabled) stop();
  });
  return show;
}
