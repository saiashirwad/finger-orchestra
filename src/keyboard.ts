import { performanceKeys, shortcuts, computerKey } from "./input";
import { connectMidi } from "./midi";
const el = (id: string) => document.getElementById(id)!;
const button = (id: string) => document.querySelector<HTMLButtonElement>("#" + id)!;
const pressed = (id: string, value: boolean) =>
  button(id).setAttribute("aria-pressed", String(value));
export function mountKeyboard(
  unlock: () => void,
  start: Parameters<typeof performanceKeys>[0],
  modulation: (amount: number) => void,
) {
  let octave = 0;
  const keys = performanceKeys(start, refresh);
  function pitch(i: number) {
    return 48 + octave * 12 + i;
  }
  let white = 0;
  const keyboard = Array.from(shortcuts, (c, i) => {
    const k = document.createElement("button");
    const black = [1, 3, 6, 8, 10].includes(i % 12);
    k.className = black ? "black" : "white";
    k.textContent = c.toUpperCase();
    if (black) k.style.left = (white / 15) * 100 + "%";
    else white++;
    k.addEventListener("pointerdown", (e) => {
      k.setPointerCapture(e.pointerId);
      keys.press("finger" + e.pointerId, pitch(i), 0.8);
    });
    k.addEventListener("lostpointercapture", (e) => keys.lift("finger" + e.pointerId));
    k.addEventListener("click", (e) => {
      if (e.detail === 0) {
        keys.press("tap" + i, pitch(i));
        setTimeout(() => keys.lift("tap" + i), 300);
      }
    });
    el("keys").append(k);
    return k;
  });
  function refresh() {
    const active = keys.sounding();
    keyboard.forEach((k, i) => k.setAttribute("aria-pressed", String(active.has(pitch(i)))));
  }
  function transpose(step: number) {
    octave += step;
    el("octave").textContent = (octave > 0 ? "+" : "") + octave;
    button("down").disabled = octave <= -2;
    button("up").disabled = octave >= 2;
    keyboard.forEach((k, i) => (k.title = "MIDI " + pitch(i) + " · " + shortcuts[i].toUpperCase()));
    refresh();
  }
  button("down").addEventListener("click", () => transpose(-1));
  button("up").addEventListener("click", () => transpose(1));
  button("hold").addEventListener("click", () => {
    keys.toggleHold();
    pressed("hold", keys.hold);
  });
  window.addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "Escape") {
      keys.clear();

      return;
    }
    if (e.target instanceof Element && e.target.matches("select")) return;
    const i = computerKey(e);
    if (i >= 0) {
      e.preventDefault();
      keys.press("key" + i, pitch(i), 0.82);
    }
  });
  window.addEventListener("keyup", (e) => keys.lift("key" + computerKey(e)));
  window.addEventListener("blur", () => {
    keys.clear("key");
    keys.clear("finger");
  });
  connectMidi(
    unlock,
    (data) => {
      if (data.length === 3 && (data[0] & 240) === 176 && data[1] === 1) modulation(data[2] / 127);
      else keys.midi(data);
    },
    () => keys.clear("midi:"),
  );
  transpose(0);
  return keys;
}
