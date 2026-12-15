import "./style.css";
import { mountConductor } from "./conduct.ts";
import { byId } from "./dom.ts";
import { createInstrument } from "./instrument.ts";
import { mountKeyboard } from "./keyboard.ts";
import { playback } from "./playback.ts";

const hint = byId("hint");
function message(text: string) {
  hint.hidden = false;
  hint.classList.remove("quiet");
  hint.textContent = text;
}
function fail(error: unknown) {
  console.error(error);
  message("Audio unavailable. Reload to try again.");
}
async function init() {
  if (!navigator.gpu) {
    message("No WebGPU");
    return;
  }
  const model = await createInstrument();
  const player = playback(model, fail);
  mountConductor(model, () => player.unlock());
  window.addEventListener("pointerdown", () => player.unlock(), { once: true });
  message("Play Z–M or Q–I, or use a MIDI keyboard, then conduct with your left hand.");
  mountKeyboard(
    () => player.unlock(),
    (note, velocity) => {
      const audio = player.unlock();
      if (audio.state === "suspended") {
        message("Tap to enable audio");
        audio.addEventListener("statechange", () => hint.classList.add("quiet"), { once: true });
      } else hint.classList.add("quiet");
      return player.start(note, velocity);
    },
    (amount) => {
      model.settings.pressure = amount;
    },
  );
}
void init().catch(fail);
