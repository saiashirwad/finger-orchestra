import {
  fingerSources,
  mapper,
  neutral,
  presets,
  unit,
  type Expression,
  type Route,
  type Signals,
  type Target,
} from "./mappings.ts";
export type Point = { x: number; y: number; z?: number };
export type ConductState = {
  tips: { target: Target; value: number }[][];
  signals: Signals | undefined;
  controls: Expression;
  tracking: boolean;
};

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function extension(hand: Point[]) {
  const wrist = hand[0];
  const span = Math.max(0.001, distance(hand[5], hand[17]));
  return fingerSources.map((_, i) => {
    const tip = hand[4 + i * 4],
      joint = hand[2 + i * 4],
      base = hand[1 + i * 4];
    if (!i) return unit((distance(tip, hand[17]) / span - 1.04) / 0.59);
    const length = Math.max(0.001, distance(base, joint) + distance(joint, tip));
    const straight = unit((distance(tip, base) / length - 0.68) / 0.29);
    const reach = unit((distance(tip, wrist) - distance(joint, wrist)) / (0.46 * span));
    return straight * reach;
  });
}

// This controller has no note or transport interface. Its outputs are
// continuous multipliers for the live instrumental model.
export function conductor(routes: Route[] = presets[0].routes) {
  const mapping = mapper();
  let signals: Signals | undefined;
  let x = 0.5,
    y = 0.5,
    closedSince = Infinity;
  let lastSeen = -Infinity,
    lastBeat = -Infinity,
    armed = false,
    tracking = false;
  let controls: Expression = { ...neutral };
  function reset() {
    mapping.reset();
    signals = undefined;
    closedSince = Infinity;
    armed = false;
    lastSeen = lastBeat = -Infinity;
    tracking = false;
    x = y = 0.5;
    controls = { ...neutral };
  }
  function frame(hand: Point[], now: number): ConductState {
    const dt = tracking ? now - lastSeen : 0;
    if (tracking && dt > 200) reset();
    if (hand.length === 21) {
      const palm = hand[9];
      const first = !tracking;
      const smooth = first ? 1 : 1 - Math.exp(-dt / 70);
      const speed = first ? 0 : ((palm.y - y) * smooth * 1000) / Math.max(1, dt);
      const lateral = first ? 0 : ((palm.x - x) * smooth * 1000) / Math.max(1, dt);
      x += (palm.x - x) * smooth;
      y += (palm.y - y) * smooth;
      lastSeen = now;
      tracking = true;
      if (speed < -0.43) armed = true;
      if (armed && speed > 0.95 && now - lastBeat > 360) {
        armed = false;
        lastBeat = now;
      }
      const values = extension(hand);
      const openness = values.reduce((a, b) => a + b, 0) / values.length;
      const width = distance(hand[5], hand[17]);
      const length = distance(hand[0], palm);
      const scale = Math.max(0.001, width, length * 0.8);
      const roll = Math.atan2((hand[5].z ?? 0) - (hand[17].z ?? 0), Math.max(0.001, width));
      const closed = values.slice(1).every((v) => v < 0.18) && values[0] < 0.6 && width > 0.045;
      closedSince = closed ? Math.min(now, closedSince) : Infinity;
      signals = {
        thumb: values[0],
        index: values[1],
        middle: values[2],
        ring: values[3],
        pinky: values[4],
        height: unit((0.86 - palm.y) / 0.64),
        position: unit((0.86 - palm.x) / 0.72),
        openness,
        pinch: closed ? 0 : unit((0.85 - distance(hand[4], hand[8]) / scale) / 0.68),
        roll: unit(0.5 + roll / 2),
        distance: unit((0.33 - length) / 0.24),
        speed: unit((Math.hypot(lateral, speed) - 0.07) / 1.5),
        downbeat: Math.exp(-(now - lastBeat) / 125),
        fist: Number(now - closedSince >= 120),
      };
      controls = mapping.map(signals, routes, dt);
    }
    const tips = fingerSources.map((source) =>
      routes
        .filter((r) => r.source === source)
        .map(({ target }) => ({ target, value: mapping.levels.get(target) ?? 0 })),
    );
    return { tips, signals, controls, tracking };
  }
  return { frame, reset };
}
