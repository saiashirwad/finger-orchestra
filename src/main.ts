import "./style.css";
import { mountCanvas } from "./canvas.ts";
import { createInstrument, playback } from "./instrument.ts";
import { mountKeyboard } from "./keyboard.ts";

const el = (id: string) => document.getElementById(id)!;
const hint = el("hint");
function message(text: string) {
  hint.classList.remove("quiet");
  hint.textContent = text;
}
function panel(button: string, target: string) {
  const toggle = el(button);
  const content = el(target);
  function show(open: boolean) {
    content.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }
  toggle.addEventListener("click", () => show(Boolean(content.hidden)));
  return show;
}
const settings = panel("settings", "panel");
panel("piano", "keyboard");
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") settings(false);
});
window.addEventListener("pointerdown", (e) => {
  if (
    e.target instanceof Node &&
    !el("panel").contains(e.target) &&
    !el("settings").contains(e.target)
  )
    settings(false);
});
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
  const view = mountCanvas(document.querySelector("canvas")!, model.settings);
  const player = playback(model, view.audio, fail);
  window.addEventListener("pointerdown", player.unlock, { once: true });
  const controls = [
    ["volume", "Volume"],
    ["stiffness", "Stiffness"],
    ["coupling", "Coupling"],
    ["body", "Body"],
    ["sustain", "Sustain"],
    ["damping", "Damping"],
  ] as const;
  for (const [key, name] of controls) {
    const label = document.createElement("label");
    const value = document.createElement("output");
    const input = document.createElement("input");
    input.type = "range";
    input.value = String(model.settings[key] * 100);
    value.textContent = input.value + "%";
    label.append(name, value, input);
    input.addEventListener("input", () => {
      const level = input.valueAsNumber / 100;
      if (key === "volume") player.volume(level);
      else model.settings[key] = level;
      value.textContent = input.value + "%";
    });
    el("controls").append(label);
  }
  message(
    matchMedia("(pointer:coarse)").matches ? "Open the keyboard to play" : "Play Z–M, Q–I or MIDI",
  );
  mountKeyboard(
    player.unlock,
    (note, velocity) => {
      const audio = player.unlock();
      if (audio.state === "suspended") {
        message("Tap to enable audio");
        audio.addEventListener("statechange", () => hint.classList.add("quiet"), { once: true });
      } else hint.classList.add("quiet");
      return player.start(note, velocity);
    },
    (amount) => {
      model.settings.hardness = 0.12 + 0.83 * amount;
      view.request();
    },
  );
}
void init().catch(fail);
