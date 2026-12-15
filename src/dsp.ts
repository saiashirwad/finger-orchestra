export function releaseRate(damping: number) {
  "use gpu";
  return 3.5 + 33 * damping * damping;
}

export function peak(f: number, center: number, q: number) {
  "use gpu";
  const u = ((f - center) * q) / center;
  return 1 / (1 + u * u);
}
