// Each section has a playable register, stereo position and orchestral balance.
export const sections = [
  { name: "Violins", low: 55, high: 86, pan: -0.46, level: 0.9 },
  { name: "Violas", low: 48, high: 79, pan: -0.22, level: 0.66 },
  { name: "Cellos", low: 36, high: 72, pan: 0.24, level: 0.67 },
  { name: "Basses", low: 28, high: 55, pan: 0.37, level: 0.44 },
  { name: "Flute", low: 60, high: 91, pan: -0.18, level: 0.63 },
  { name: "Oboe", low: 58, high: 84, pan: 0.09, level: 0.46 },
  { name: "Clarinet", low: 50, high: 84, pan: -0.09, level: 0.72 },
  { name: "Bassoon", low: 34, high: 72, pan: 0.21, level: 0.55 },
  { name: "Horn", low: 38, high: 64, pan: -0.31, level: 0.76 },
  { name: "Trumpet", low: 55, high: 81, pan: 0.13, level: 0.29 },
  { name: "Trombone", low: 35, high: 65, pan: 0.29, level: 0.39 },
  { name: "Tuba", low: 29, high: 58, pan: 0.08, level: 0.43 },
];
export const families = ["Strings", "Woodwinds", "Brass"];
export const sectionsPerFamily = 4;
export const familyOf = (i: number) => Math.floor(i / sectionsPerFamily);
export const roles = ["Chord", "Top", "Bass", "Inner"] as const;
export type Role = (typeof roles)[number];

export function newMix() {
  return {
    groups: [0.84, 0.58, 0.52],
    parts: sections.map(({ level }, i) => ({
      level,
      mute: false,
      solo: false,
      role: defaultRole(i),
    })),
  };
}
function defaultRole(i: number): Role {
  if ([3, 7, 11].includes(i)) return "Bass";
  if ([4, 5, 9].includes(i)) return "Top";
  if ([1, 6, 8].includes(i)) return "Inner";
  return "Chord";
}
export type Mix = ReturnType<typeof newMix>;

export function gains(mix: Mix) {
  const solo = mix.parts.some((p) => p.solo);
  return mix.parts.map((p, i) =>
    p.mute || (solo && !p.solo) ? 0 : mix.groups[familyOf(i)] * p.level,
  );
}

export function plays(role: Role, hz: number, low: number, high: number, count: number) {
  if (role === "Top") return hz === high;
  if (role === "Bass") return hz === low;
  if (role === "Inner" && count > 2) return hz > low && hz < high;
  return true;
}

// Octave-fold at the instrument's limits without changing pitch class.
export function register(note: number, i: number) {
  const { low, high } = sections[i];
  if (note < low) return note + 12 * Math.ceil((low - note) / 12);
  if (note > high) return note - 12 * Math.ceil((note - high) / 12);
  return note;
}
