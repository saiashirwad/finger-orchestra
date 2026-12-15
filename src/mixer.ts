import type { Parameters } from "./instrument.ts";
import { families, newMix, roles, sections } from "./stage.ts";

function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}

function level(name: string, initial: number, onInput: (level: number) => void, rotary = false) {
  const box = node("div", rotary ? "dial" : "fader");
  const input = node("input", "level");
  input.type = "range";
  input.setAttribute("aria-label", name);
  const value = node("output", "readout");
  function update(percent: number) {
    const v = Math.round(Math.max(0, Math.min(100, percent)));
    input.value = String(v);
    value.textContent = v + "%";
    input.setAttribute("aria-valuetext", value.textContent);
    box.style.setProperty("--amount", v + "%");
    box.style.setProperty("--angle", v * 2.7 + "deg");
    onInput(v / 100);
  }
  update(initial * 100);
  input.addEventListener("input", () => update(input.valueAsNumber));
  input.addEventListener("dblclick", () => update(initial * 100));
  if (rotary) {
    input.title = "Drag up or right to increase. Hold Shift for fine adjustment.";
    let start = 0,
      origin = 0;
    input.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      input.focus({ preventScroll: true });
      input.setPointerCapture(e.pointerId);
      start = e.clientX - e.clientY;
      origin = input.valueAsNumber;
    });
    input.addEventListener("pointermove", (e) => {
      if (input.hasPointerCapture(e.pointerId))
        update(origin + (e.clientX - e.clientY - start) * (e.shiftKey ? 0.12 : 0.7));
    });
    input.addEventListener("pointerup", (e) => {
      if (input.hasPointerCapture(e.pointerId)) input.releasePointerCapture(e.pointerId);
    });
    box.append(node("div", "ticks"), node("div", "arc"), node("div", "cap"));
  }
  box.append(input, value);
  return box;
}

export function mountMixer(container: HTMLElement, settings: Parameters) {
  const mix = settings.mix;
  const parts = node("div", "families");
  const toolbar = node("div", "mixbar");
  const reset = node("button", "reset", "Reset mix");
  const initialHall = settings.hall;
  const hall = node("div", "space");
  function resetHall() {
    hall.replaceChildren(
      "Hall",
      level("Hall", initialHall, (v) => (settings.hall = v)),
    );
  }
  resetHall();
  toolbar.append(node("h2", "", "Orchestra"), hall, reset);
  container.append(toolbar, parts);

  function draw() {
    parts.replaceChildren();
    const sync: (() => void)[] = [];
    families.forEach((name, index) => {
      const group = node("section", "family");
      const top = node("div", "family-head");
      const title = node("h3", "", name);
      top.append(
        title,
        level(name, mix.groups[index], (v) => (mix.groups[index] = v), true),
      );
      group.append(top);
      for (let i = index * 4; i < index * 4 + 4; i++) {
        const part = mix.parts[i];
        const label = sections[i].name;
        const row = node("div", "desk");
        const strip = node("div", "strip");
        const select = node("select", "role");
        select.setAttribute("aria-label", label + " voicing");
        select.title = "Which notes of a chord to play";
        for (const role of roles) {
          const option = node("option", "", role);
          option.selected = role === part.role;
          select.append(option);
        }
        select.addEventListener("change", () => {
          part.role = roles[select.selectedIndex];
          select.blur();
        });
        strip.append(node("span", "part", label), select);
        for (const action of ["mute", "solo"] as const) {
          const btn = node("button", action, action === "mute" ? "M" : "S");
          btn.title = (action === "mute" ? "Mute " : "Solo ") + label;
          btn.setAttribute("aria-label", btn.title);
          btn.addEventListener("click", () => {
            part[action] = !part[action];
            for (const refresh of sync) refresh();
          });
          sync.push(() => btn.setAttribute("aria-pressed", String(part[action])));
          strip.append(btn);
        }
        sync.push(() =>
          row.classList.toggle("dim", part.mute || (!part.solo && mix.parts.some((p) => p.solo))),
        );
        row.append(
          strip,
          level(label, part.level, (v) => (part.level = v)),
        );
        group.append(row);
      }
      parts.append(group);
    });
    for (const refresh of sync) refresh();
  }
  reset.addEventListener("click", () => {
    Object.assign(mix, newMix());
    resetHall();
    draw();
  });
  draw();
}
