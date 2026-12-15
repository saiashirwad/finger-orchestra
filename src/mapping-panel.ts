import { buttonById, byId, node } from "./dom.ts";
import {
  destinations,
  parseRoutes,
  presets,
  route,
  sourceKeys,
  sources,
  targetKeys,
  type Route,
  type Signals,
  type Source,
} from "./mappings.ts";

const key = "fingorchestra.conduct.v1";
const legacyKey = "silkwood.conduct.v1";
type Preset = { name: string; routes: Route[] };
type Library = { active: Preset; saved: Preset[] };

function parse(value: unknown): Preset | undefined {
  if (
    !value ||
    typeof value !== "object" ||
    !("routes" in value) ||
    !("name" in value) ||
    typeof value.name !== "string"
  )
    return undefined;
  const routes = parseRoutes(value.routes);
  return routes ? { name: value.name, routes } : undefined;
}

function load(): Library {
  try {
    const raw = localStorage.getItem(key) ?? localStorage.getItem(legacyKey);
    const data: unknown = JSON.parse(raw ?? "null");
    if (
      data &&
      typeof data === "object" &&
      "active" in data &&
      "saved" in data &&
      Array.isArray(data.saved)
    ) {
      const active = parse(data.active);
      if (active) {
        // Editing a built-in clears its name. Only refresh unedited defaults.
        const builtin = presets.find((preset) => preset.name === active.name);
        if (builtin) active.routes = structuredClone(builtin.routes);
        const saved: Preset[] = [];
        for (const item of data.saved) {
          const preset = parse(item);
          if (preset) saved.push(preset);
        }
        return { active, saved };
      }
    }
  } catch {
    /* In private browsing the editor also works in memory. */
  }
  return { active: structuredClone(presets[0]), saved: [] };
}

export function mappingPanel() {
  const button = buttonById("mapping-toggle");
  const panel = byId("mappings");
  const library = load();
  const { active, saved } = library;
  const meters = new Map<Source, HTMLMeterElement>();
  const menu = node("select");
  menu.setAttribute("aria-label", "Gesture preset");
  const save = node("button", "", "Save as");
  const remove = node("button", "", "Delete");
  const row = node("div", "preset-bar");
  row.append(menu, save, remove);
  const form = node("form");
  const name = node("input");
  name.placeholder = "Preset name";
  name.setAttribute("aria-label", "Preset name");
  name.maxLength = 32;
  name.required = true;
  const cancel = node("button", "", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => {
    form.hidden = true;
    row.hidden = false;
  });
  form.append(name, node("button", "", "Save"), cancel);
  form.hidden = true;
  const notice = node("div");
  notice.setAttribute("role", "status");
  const list = node("div", "gesture-list");
  panel.append(row, form, notice, list);
  const presetsList = () => [...presets, ...saved];
  let saveTimer: number | undefined;
  function flush() {
    if (saveTimer !== undefined) {
      clearTimeout(saveTimer);
      saveTimer = undefined;
    }
    try {
      localStorage.setItem(key, JSON.stringify(library));
      notice.textContent = "";
    } catch {
      notice.textContent = "Storage unavailable. Changes last until reload.";
    }
  }
  function scheduleWrite() {
    if (saveTimer !== undefined) clearTimeout(saveTimer);
    saveTimer = window.setTimeout(flush, 120);
  }
  function options() {
    const items = presetsList();
    menu.replaceChildren(...items.map((p) => new Option(p.name, p.name)));
    if (!items.some((p) => p.name === active.name)) menu.add(new Option("Custom", ""));
    menu.value = active.name;
    remove.hidden = !saved.some((p) => p.name === active.name);
  }
  function changed() {
    if (active.name) {
      active.name = "";
      options();
    }
    scheduleWrite();
  }
  function choose(p: Preset) {
    active.name = p.name;
    active.routes.splice(0, active.routes.length, ...structuredClone(p.routes));
    notice.textContent = "";
    options();
    draw();
    flush();
  }
  menu.addEventListener("change", () => {
    const p = presetsList().find((item) => item.name === menu.value);
    if (p) choose(p);
    menu.blur();
  });
  save.addEventListener("click", () => {
    row.hidden = true;
    form.hidden = false;
    name.setCustomValidity("");
    name.value = "";
    name.focus();
  });
  name.addEventListener("input", () => name.setCustomValidity(""));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const label = name.value.trim();
    if (
      !label ||
      [...presetsList().map((p) => p.name), "Custom"].some(
        (s) => s.toLowerCase() === label.toLowerCase(),
      )
    ) {
      name.setCustomValidity("Enter a unique preset name.");
      name.reportValidity();
      return;
    }
    const copy = { name: label, routes: structuredClone(active.routes) };
    saved.push(copy);
    form.hidden = true;
    row.hidden = false;
    choose(copy);
  });
  remove.addEventListener("click", () => {
    const i = saved.findIndex((p) => p.name === active.name);
    if (i < 0) return;
    saved.splice(i, 1);
    active.name = "";
    options();
    flush();
  });

  function editor(r: Route, refresh: () => void) {
    const box = node("div", "route");
    const target = node("select");
    target.setAttribute("aria-label", sources[r.source] + " parameter");
    for (const t of targetKeys) {
      const option = new Option(destinations[t], t);
      option.disabled = active.routes.some(
        (other) => other !== r && other.source === r.source && other.target === t,
      );
      target.add(option);
    }
    target.value = r.target;
    target.addEventListener("change", () => {
      r.target = targetKeys[target.selectedIndex];
      changed();
      refresh();
    });
    const reverse = node("button", "", "Invert");
    reverse.setAttribute("aria-pressed", String(r.invert));
    reverse.addEventListener("click", () => {
      r.invert = !r.invert;
      reverse.setAttribute("aria-pressed", String(r.invert));
      changed();
    });
    const del = node("button", "", "×");
    del.setAttribute("aria-label", "Remove " + destinations[r.target]);
    del.addEventListener("click", () => {
      active.routes.splice(active.routes.indexOf(r), 1);
      changed();
      refresh();
    });
    const head = node("div");
    head.append(target, reverse, del);
    box.append(head);
    const grid = node("div", "route-grid");
    for (const [field, title, min, max, unit] of [
      ["min", "Min", 0, 100, "%"],
      ["max", "Max", 0, 100, "%"],
      ["sensitivity", "Sensitivity", 10, 300, "%"],
      ["smoothing", "Smoothing", 0, 500, " ms"],
    ] as const) {
      const label = node("label", "", title),
        value = node("output", "", r[field] + unit),
        input = node("input");
      input.type = "range";
      input.min = String(min);
      input.max = String(max);
      input.value = String(r[field]);
      input.setAttribute(
        "aria-label",
        sources[r.source] + " " + destinations[r.target] + " " + title,
      );
      input.addEventListener("input", () => {
        const v = input.valueAsNumber;
        r[field] = field === "min" ? Math.min(v, r.max) : field === "max" ? Math.max(v, r.min) : v;
        input.value = String(r[field]);
        value.textContent = r[field] + unit;
        changed();
      });
      label.append(value, input);
      grid.append(label);
    }
    box.append(grid);
    return box;
  }
  function draw() {
    list.replaceChildren();
    for (const source of sourceKeys) {
      const detail = node("details");
      const summary = node("summary");
      const meter = node("meter");
      meter.min = 0;
      meter.max = 1;
      meter.setAttribute("aria-label", sources[source] + " input");
      meters.set(source, meter);
      const targets = node("span");
      summary.append(node("span", "", sources[source]), targets, meter);
      const body = node("div");
      detail.append(summary, body);
      function refresh() {
        const routes = active.routes.filter((r) => r.source === source);
        targets.textContent = routes.map((r) => destinations[r.target]).join(" + ") || "Off";
        targets.title = targets.textContent;
        body.replaceChildren(...routes.map((r) => editor(r, refresh)));
        const available = targetKeys.find((t) => !routes.some((r) => r.target === t));
        if (available) {
          const add = node("button", "", "+ Add parameter");
          add.addEventListener("click", () => {
            active.routes.push(route(source, available));
            changed();
            refresh();
            body.querySelectorAll("select")[routes.length].focus();
          });
          body.append(add);
        }
      }
      detail.addEventListener("toggle", () => {
        if (!detail.open) return;
        for (const item of list.querySelectorAll("details")) if (item !== detail) item.open = false;
        requestAnimationFrame(() => detail.scrollIntoView({ block: "nearest" }));
      });
      refresh();
      list.append(detail);
    }
  }
  function show(open: boolean) {
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (!open) {
      if (saveTimer !== undefined) flush();
      button.focus({ preventScroll: true });
      form.hidden = true;
      row.hidden = false;
    }
  }
  button.addEventListener("click", () => show(Boolean(panel.hidden)));
  byId("mapping-close").addEventListener("click", () => show(false));
  window.addEventListener(
    "keydown",
    (event) => {
      if (panel.hidden || !(event.target instanceof Element)) return;
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        show(false);
      } else if (event.target.matches("input[type=text],input:not([type])"))
        event.stopImmediatePropagation();
    },
    { capture: true },
  );
  window.addEventListener("pagehide", () => {
    if (saveTimer !== undefined) flush();
  });
  options();
  draw();
  return {
    // Mutated in place by choose() and route edits so conductor keeps this reference.
    routes: active.routes,
    close() {
      if (!panel.hidden) show(false);
    },
    update(signals?: Signals) {
      if (panel.hidden) return;
      for (const [s, meter] of meters) meter.value = signals?.[s] ?? 0;
    },
  };
}
