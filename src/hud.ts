import type { conductor, Point } from "./gesture.ts";
import { destinations, type Target } from "./mappings.ts";
import { sections } from "./stage.ts";

type Frame = ReturnType<ReturnType<typeof conductor>["frame"]>;
const tau = Math.PI * 2;
const colors = {
  strings: "#ffe4b6",
  winds: "#68f4df",
  brass: "#ffa45f",
  tone: "#9fdcff",
  vibrato: "#d1afff",
};
const tint: Partial<Record<Target, string>> = colors;
const families = [colors.strings, colors.winds, colors.brass];

export function project(p: Point, w: number, h: number, vw: number, vh: number) {
  const scale = Math.max(w / vw, h / vh);
  return { x: w / 2 + (0.5 - p.x) * vw * scale, y: h / 2 + (p.y - 0.5) * vh * scale };
}

function glyph(c: CanvasRenderingContext2D, target: Target | undefined, v: number, t: number) {
  const arc = (r: number, start: number, end: number) => {
    c.beginPath();
    c.arc(0, 0, r, start, end);
    c.stroke();
  };
  c.lineWidth = 1.6;
  arc(16, -tau / 4, tau * (v - 0.25));
  c.globalAlpha = 0.36;
  arc(16, 0, tau);
  c.globalAlpha = 1;
  c.lineWidth = 1;
  if (target === "tone" || target === "winds") {
    for (let j = 0; j < 20 * v; j++) {
      c.rotate(tau / 20);
      if (target === "winds") {
        c.beginPath();
        c.arc(22 + 2 * Math.sin(t * 2 + j), 0, 1.4, 0, tau);
        c.fill();
      } else {
        c.beginPath();
        c.moveTo(20, 0);
        c.lineTo(23 + 4 * (j % 2), 0);
        c.stroke();
      }
    }
  } else if (target === "strings") {
    for (let j = -2; j <= 2; j++) {
      c.beginPath();
      c.moveTo(-11, j * 3);
      const a = 9 * v * Math.sin(t * 3 + j * 0.5);
      c.bezierCurveTo(-3, j * 3 + a, 3, j * 3 - a, 11, j * 3);
      c.stroke();
    }
  } else if (target === "brass") {
    for (let j = 0; j < 3; j++) arc(20 + j * 4, -tau * 0.25 - v, -tau * 0.25 + v);
  } else if (target === "vibrato") {
    for (let j = 0; j < 2; j++) arc(6 + j * 5 + 2 * v * Math.sin(t * 7 + j), 0, tau);
  }
}

export function hud(canvas: HTMLCanvasElement, video: HTMLVideoElement) {
  const c = canvas.getContext("2d")!;
  let prior: Point[] = [];
  return (now: number, hand: Point[], state: Frame, desks: Point[]) => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      dpr = Math.min(2, devicePixelRatio);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "500 12px system-ui";
    for (const [i, p] of desks.entries()) {
      const v = p.z ?? 0,
        x = p.x * w,
        y = p.y * h;
      c.fillStyle = families[Math.floor(i / 4)];
      c.globalAlpha = 0.38 + 0.62 * v;
      c.beginPath();
      c.arc(x, y, 1.5 + v * 4, 0, tau);
      c.fill();
      c.globalAlpha = 0.37 + Math.min(0.63, v * 2);
      c.fillText(
        sections[i].name,
        x,
        y + 19 + (w < 800 ? (i % 2) * 15 : 0),
        Math.min(85, w / (w < 800 ? 6 : 12) - 3),
      );
    }
    c.globalAlpha = 1;
    if (!hand.length || !video.videoWidth) {
      prior = [];
      return;
    }
    const at = (i: number) => project(hand[i], w, h, video.videoWidth, video.videoHeight);
    const palm = at(9);
    const tips = state.tips.map((_, i) => {
      const p = at((i + 1) * 4),
        old = prior[i] ?? p;
      return { x: old.x + 0.65 * (p.x - old.x), y: old.y + 0.65 * (p.y - old.y) };
    });
    prior = tips;
    const assigned = tips.filter((_, i) => state.tips[i].length);
    if (!assigned.length) return;
    c.lineWidth = 1;
    c.strokeStyle = "#dbfff984";
    c.beginPath();
    c.moveTo(assigned[0].x, assigned[0].y);
    for (const [i, p] of assigned.slice(1).entries()) {
      const a = assigned[i];
      c.quadraticCurveTo((a.x + p.x) / 2, (a.y + p.y) / 2 + Math.abs(p.x - a.x) * 0.24, p.x, p.y);
    }
    c.stroke();
    const used: Point[] = [];
    c.font = "600 12px system-ui";
    for (const [i, p] of tips.entries()) {
      const routes = state.tips[i],
        first = routes[0];
      if (!first) continue;
      const color = tint[first.target] ?? "#ddfff7";
      c.save();
      c.translate(p.x, p.y);
      c.strokeStyle = c.fillStyle = color;
      c.shadowColor = color;
      c.shadowBlur = 7;
      glyph(c, first.target, first.value, now / 1000);
      c.restore();
      const angle = Math.atan2(p.y - palm.y, p.x - palm.x);
      let label = p;
      for (const radius of [54, 88, 124, 160]) {
        for (const offset of [0, 0.6, -0.6, 1.3, -1.3, 2, -2, Math.PI]) {
          const x = Math.max(63, Math.min(w - 63, p.x + radius * Math.cos(angle + offset)));
          const y = Math.max(18, Math.min(h * 0.74, p.y + radius * Math.sin(angle + offset)));
          if (
            used.some((q) => Math.abs(q.x - x) < 124 && Math.abs(q.y - y) < 36) ||
            assigned.some((q) => Math.abs(q.x - x) < 76 && Math.abs(q.y - y) < 37)
          )
            continue;
          label = { x, y };
          break;
        }
        if (label !== p) break;
      }
      if (label === p) continue;
      used.push(label);
      c.save();
      c.strokeStyle = color;
      c.globalAlpha = 0.55;
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(label.x, label.y + (label.y < p.y ? 11 : -11));
      c.stroke();
      c.globalAlpha = 1;
      c.shadowColor = "#000";
      c.shadowBlur = 5;
      c.fillStyle = color;
      const name = destinations[first.target].replace(" level", "");
      c.fillText(
        name +
          "  " +
          Math.round(first.value * 100) +
          "%" +
          (routes.length > 1 ? " +" + (routes.length - 1) : ""),
        label.x,
        label.y,
        118,
      );
      c.restore();
    }
  };
}
