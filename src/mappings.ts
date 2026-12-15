export const fingerSources = ["thumb", "index", "middle", "ring", "pinky"] as const;
export const sources = {
  thumb: "Thumb",
  index: "Index",
  middle: "Middle",
  ring: "Ring",
  pinky: "Pinky",
  height: "Hand height",
  position: "Left / right",
  openness: "Finger openness",
  pinch: "Thumb–index pinch",
  roll: "Wrist rotation",
  distance: "Camera distance",
  speed: "Movement speed",
  downbeat: "Downbeat",
  fist: "Closed fist",
};
export const destinations = {
  gain: "Dynamics",
  balance: "Strings ↔ Brass",
  tone: "Brightness",
  vibrato: "Vibrato",
  bow: "Bow pressure",
  hall: "Hall depth",
  articulation: "Articulation",
  accent: "Accent",
  mute: "Mute",
  strings: "Strings level",
  winds: "Woodwinds level",
  brass: "Brass level",
};
export type Source = keyof typeof sources;
export type Target = keyof typeof destinations;
export type Signals = Record<Source, number>;
export type Route = {
  source: Source;
  target: Target;
  min: number;
  max: number;
  invert: boolean;
  sensitivity: number;
  smoothing: number;
};
export const sourceKeys = Object.keys(sources).filter((k): k is Source =>
  Object.hasOwn(sources, k),
);
export const targetKeys = Object.keys(destinations).filter((k): k is Target =>
  Object.hasOwn(destinations, k),
);

export const neutral = {
  gain: 1,
  tone: 0,
  accent: 0,
  balance: 0,
  vibrato: 1,
  bow: 0,
  hall: null as number | null,
  articulation: 0,
  mute: 0,
  strings: 1,
  winds: 1,
  brass: 1,
};
export type Expression = typeof neutral;
export function route(source: Source, target: Target, min = 0, max = 100): Route {
  return {
    source,
    target,
    min,
    max,
    invert: false,
    sensitivity: 100,
    smoothing: source === "downbeat" || source === "fist" ? 0 : 65,
  };
}
const classic = [route("height", "gain"), route("openness", "tone"), route("downbeat", "accent")];
export const presets = [
  {
    name: "Fingertips",
    routes: [
      route("index", "strings"),
      route("middle", "winds"),
      route("ring", "brass"),
      route("height", "gain"),
      route("fist", "mute"),
    ],
  },
  {
    name: "Five fingers",
    routes: [
      route("thumb", "vibrato"),
      route("index", "tone"),
      route("middle", "strings"),
      route("ring", "winds"),
      route("pinky", "brass"),
      route("height", "gain"),
      route("roll", "bow"),
      { ...route("distance", "hall", 8, 78), invert: true },
      route("downbeat", "accent"),
      route("fist", "mute"),
    ],
  },
  {
    name: "Conductor",
    routes: [
      ...classic,
      route("position", "balance"),
      route("pinch", "vibrato", 10),
      route("roll", "bow"),
      { ...route("distance", "hall", 8, 78), invert: true },
      route("speed", "articulation"),
      route("fist", "mute"),
    ],
  },
  {
    name: "Crescendo",
    routes: [
      route("height", "gain"),
      route("height", "tone", 25, 90),
      route("height", "brass"),
      route("pinch", "vibrato"),
      route("downbeat", "accent"),
    ],
  },
  { name: "Essentials", routes: classic },
];
export function unit(x: number) {
  return Math.min(1, Math.max(0, x));
}

// Mapping values are normalized. Only this boundary converts them to synth units.
function apply(out: Expression, key: Target, v: number) {
  switch (key) {
    case "gain":
      out.gain = 0.15 + 1.12 * v;
      break;
    case "tone":
      out.tone = (v - 0.5) * 0.86;
      break;
    case "balance":
      out.balance = v * 2 - 1;
      break;
    case "bow":
      out.bow = (v - 0.5) * 0.9;
      break;
    case "vibrato":
      out.vibrato = v * 2.5;
      break;
    case "mute":
      out.mute = v >= 0.5 ? 1 : 0;
      break;
    default:
      out[key] = v;
  }
}
export function mapper() {
  const levels = new Map<Target, number>();
  let memory = new WeakMap<Route, number>();
  function map(signals: Signals, routes: Route[], dt: number) {
    const sums = new Map<Target, { total: number; count: number }>();
    for (const r of routes) {
      const input = signals[r.source];
      const value = 1 - (1 - unit(input)) ** (r.sensitivity / 100);
      const previous = memory.get(r) ?? value;
      const smoothed =
        r.smoothing === 0 ? value : value + (previous - value) * Math.exp(-dt / r.smoothing);
      memory.set(r, smoothed);
      const output = (r.min + (r.max - r.min) * (r.invert ? 1 - smoothed : smoothed)) / 100;
      const group = sums.get(r.target) ?? { total: 0, count: 0 };
      group.total += output;
      group.count++;
      sums.set(r.target, group);
    }
    const out = { ...neutral };
    levels.clear();
    for (const [target, { total, count }] of sums) {
      levels.set(target, total / count);
      apply(out, target, total / count);
    }
    return out;
  }
  return {
    map,
    levels,
    reset() {
      memory = new WeakMap();
      levels.clear();
    },
  };
}

export function parseRoutes(value: unknown): Route[] | undefined {
  if (!Array.isArray(value) || value.length > sourceKeys.length * targetKeys.length)
    return undefined;
  const result: Route[] = [];
  for (const item of value as unknown[]) {
    if (!item || typeof item !== "object") return undefined;
    const r = item as Partial<Route>;
    if (
      !r.source ||
      !sourceKeys.includes(r.source) ||
      !r.target ||
      !targetKeys.includes(r.target) ||
      typeof r.invert !== "boolean"
    )
      return undefined;
    const { source, target, invert, min, max, sensitivity, smoothing } = r;
    if (
      typeof min !== "number" ||
      typeof max !== "number" ||
      typeof smoothing !== "number" ||
      typeof sensitivity !== "number" ||
      ![min, max, smoothing, sensitivity].every(Number.isFinite) ||
      min < 0 ||
      max > 100 ||
      min > max ||
      sensitivity < 10 ||
      sensitivity > 300 ||
      smoothing < 0 ||
      smoothing > 500
    )
      return undefined;
    if (result.some((v) => v.source === source && v.target === target)) return undefined;
    result.push({ source, target, invert, min, max, sensitivity, smoothing });
  }
  return result;
}
