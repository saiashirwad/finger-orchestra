import { slider, type SliderControl } from "./controls.ts";
import { byId, selectById } from "./dom.ts";
import type { Instrument } from "./instrument.ts";
import type { Playback } from "./playback.ts";

export type Mode = "Orchestra" | "Quartet" | "Felt";

const controlDefs = [
  ["volume", "Volume"],
  ["pressure", "Bow pressure"],
  ["stiffness", "Stiffness"],
  ["coupling", "Coupling"],
  ["body", "Body"],
  ["sustain", "Sustain"],
  ["damping", "Damping"],
] as const;
type ControlKey = (typeof controlDefs)[number][0];

export type SettingsPanel = {
  applyMode(): void;
  setPressure(amount: number): void;
};

export function mountSettings(
  model: Instrument,
  player: Playback,
  onModeChange: () => void,
): SettingsPanel {
  const controls = new Map<ControlKey, SliderControl>();
  for (const [key, name] of controlDefs) {
    const control = slider({
      id: key,
      name,
      value: model.settings[key],
      onInput: (level) => {
        if (key === "volume") player.volume(level);
        else model.settings[key] = level;
      },
    });
    controls.set(key, control);
    byId("controls").append(control.label);
  }
  const modeSelect = selectById("model");
  const pressure = controls.get("pressure")!;
  modeSelect.addEventListener("change", () => {
    onModeChange();
    modeSelect.blur();
  });
  function mode(): Mode {
    const value = modeSelect.value;
    return value === "Quartet" || value === "Felt" ? value : "Orchestra";
  }
  function applyMode() {
    const current = mode();
    const orchestra = current === "Orchestra";
    model.settings.orchestra = orchestra;
    model.settings.bowed = current !== "Felt";
    model.settings.x = model.settings.y = 0;
    for (const key of ["stiffness", "coupling", "body", "sustain"] as const) {
      byId(key).hidden = orchestra;
    }
    pressure.label.hidden = !model.settings.bowed;
    pressure.setName(orchestra ? "Expression" : "Bow pressure");
  }
  function setPressure(amount: number) {
    if (model.settings.bowed) pressure.set(amount);
    else model.settings.hardness = 0.12 + 0.83 * amount;
  }
  return { applyMode, setPressure };
}
