import "./style.css";
import { mountCanvas } from "./canvas.ts";
import { mountConductor } from "./conduct.ts";
import { byId, canvasById } from "./dom.ts";
import { createInstrument } from "./instrument.ts";
import { mountKeyboard } from "./keyboard.ts";
import { mountMixer } from "./mixer.ts";
import { playback } from "./playback.ts";
import { mountSettings } from "./settings.ts";

const hint = byId("hint");
function message(text: string) {
  hint.hidden = false;
  hint.classList.remove("quiet");
  hint.textContent = text;
}
function panel(button: string, target: string) {
  const toggle = byId(button);
  const content = byId(target);
  function show(open: boolean) {
    content.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }
  toggle.addEventListener("click", () => show(Boolean(content.hidden)));
  return show;
}
const settingsPanel = panel("settings", "panel");
const keyboardPanel = panel("piano", "keyboard");
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") settingsPanel(false);
});
window.addEventListener("pointerdown", (e) => {
  if (
    e.target instanceof Node &&
    !byId("panel").contains(e.target) &&
    !byId("settings").contains(e.target)
  )
    settingsPanel(false);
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
  mountMixer(byId("mixer"), model.settings);
  const canvas = canvasById("instrument");
  let view: ReturnType<typeof mountCanvas> | undefined;
  const player = playback(model, (pcm) => view?.audio(pcm), fail);
  const showConductor = mountConductor(model, () => player.unlock());
  const settings = mountSettings(model, player, changeMode);
  let conducting = true;
  function switchView() {
    const conductingView = model.settings.orchestra && conducting;
    byId("header").hidden = conductingView;
    if (conductingView) {
      settingsPanel(false);
      keyboardPanel(false);
    }
    byId("views").hidden = !model.settings.orchestra;
    byId("conductTab").setAttribute("aria-pressed", String(conducting));
    byId("mixTab").setAttribute("aria-pressed", String(!conducting));
    byId("mixer").hidden = !model.settings.orchestra || conducting;
    showConductor(conductingView);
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
    byId(id).addEventListener("click", () => {
      conducting = id === "conductTab";
      switchView();
    });
  function changeMode() {
    settings.applyMode();
    const orchestra = model.settings.orchestra;
    canvas.hidden = orchestra;
    canvas.setAttribute(
      "aria-label",
      model.settings.bowed
        ? "Drag to blend the quartet"
        : "Drag horizontally for strike position and vertically for felt hardness",
    );
    switchView();
    if (orchestra) view?.hide();
    else {
      view ??= mountCanvas(canvas, model.settings);
      view.request();
    }
  }
  window.addEventListener("pointerdown", () => player.unlock(), { once: true });
  changeMode();
  message(
    matchMedia("(pointer:coarse)").matches ? "Open the keyboard to play" : "Play Z–M, Q–I or MIDI",
  );
  mountKeyboard(
    () => player.unlock(),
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
      settings.setPressure(amount);
      view?.request();
    },
  );
}
void init().catch(fail);
