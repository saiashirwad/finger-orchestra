import "./style.css";
import { mountCanvas } from "./canvas.ts";
import { mountConductor } from "./conduct.ts";
import { createInstrument, playback } from "./instrument.ts";
import { mountKeyboard } from "./keyboard.ts";
import { mountMixer } from "./mixer.ts";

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
const keyboard = panel("piano", "keyboard");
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
  hint.hidden = false;
  message("Audio unavailable. Reload to try again.");
}
async function init() {
  if (!navigator.gpu) {
    hint.hidden = false;
    message("No WebGPU");
    return;
  }
  const model = await createInstrument();
  mountMixer(el("mixer"), model.settings);
  const canvas = document.querySelector("canvas")!;
  let view: ReturnType<typeof mountCanvas> | undefined;
  const mode = document.querySelector<HTMLSelectElement>("#model")!;
  const player = playback(model, (pcm) => view?.audio(pcm), fail);
  const showConductor = mountConductor(model, player.unlock);
  let conducting = true;
  function switchView() {
    const visible = model.settings.orchestra && conducting;
    document.querySelector("header")!.hidden = visible;
    if (visible) {
      settings(false);
      keyboard(false);
    }
    el("views").hidden = !model.settings.orchestra;
    el("conductTab").setAttribute("aria-pressed", String(conducting));
    el("mixTab").setAttribute("aria-pressed", String(!conducting));
    el("mixer").hidden = !model.settings.orchestra || conducting;
    hint.hidden = visible;
    showConductor(visible);
  }
  window.addEventListener("keydown", (event) => {
    if (
      event.code === "Backquote" &&
      model.settings.orchestra &&
      !event.repeat &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      conducting = !conducting;
      switchView();
    }
  });
  for (const id of ["conductTab", "mixTab"])
    el(id).addEventListener("click", () => {
      conducting = id === "conductTab";
      switchView();
    });
  function changeMode() {
    const orchestra = mode.value === "Orchestra";

    canvas.hidden = orchestra;
    model.settings.orchestra = orchestra;
    model.settings.bowed = mode.value !== "Felt";
    model.settings.x = model.settings.y = 0;
    for (const key of ["stiffness", "coupling", "body", "sustain"]) el(key).hidden = orchestra;
    el("pressure").firstChild!.textContent = orchestra ? "Expression" : "Bow pressure";
    el("pressure").hidden = !model.settings.bowed;
    if (!orchestra) view ??= mountCanvas(canvas, model.settings);
    canvas.setAttribute(
      "aria-label",
      model.settings.bowed
        ? "Drag to blend the quartet"
        : "Drag horizontally for strike position and vertically for felt hardness",
    );
    switchView();
    view?.request();
    mode.blur();
  }
  mode.addEventListener("change", changeMode);
  window.addEventListener("pointerdown", player.unlock, { once: true });
  const controls = [
    ["volume", "Volume"],
    ["pressure", "Bow pressure"],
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
    label.id = key;
    label.append(name, value, input);
    input.addEventListener("input", () => {
      const level = input.valueAsNumber / 100;
      if (key === "volume") player.volume(level);
      else model.settings[key] = level;
      value.textContent = input.value + "%";
    });
    el("controls").append(label);
  }
  changeMode();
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
      view?.strike(note, velocity);
      return player.start(note, velocity);
    },
    (amount) => {
      if (model.settings.bowed) {
        model.settings.pressure = amount;
        el("pressure").querySelector("input")!.value = String(Math.round(amount * 100));
        el("pressure").querySelector("output")!.textContent = Math.round(amount * 100) + "%";
      } else model.settings.hardness = 0.12 + 0.83 * amount;
      view?.request();
    },
  );
}
void init().catch(fail);
