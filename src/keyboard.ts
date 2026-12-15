import { computerKey, performanceKeys, type StartNote } from "./input.ts";
import { connectMidi } from "./midi.ts";

export function mountKeyboard(
  unlock: () => void,
  start: StartNote,
  modulation: (amount: number) => void,
) {
  const keys = performanceKeys(start, () => {});
  window.addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "Escape") {
      keys.clear();
      return;
    }
    if (e.target instanceof Element && e.target.matches("select, input, textarea")) return;
    const i = computerKey(e);
    if (i >= 0) {
      e.preventDefault();
      keys.press("key" + i, 48 + i, 0.82);
    }
  });
  window.addEventListener("keyup", (e) => keys.lift("key" + computerKey(e)));
  window.addEventListener("blur", () => keys.clear("key"));
  connectMidi(
    unlock,
    (data) => {
      if (data.length === 3 && (data[0] & 240) === 176 && data[1] === 1) modulation(data[2] / 127);
      else keys.midi(data);
    },
    () => keys.clear("midi:"),
  );
}
