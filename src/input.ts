export const shortcuts = "zsxdcvgbhnjmq2w3er5t6y7ui";
const codes = Array.from(shortcuts, (key) =>
  /[0-9]/.test(key) ? "Digit" + key : "Key" + key.toUpperCase(),
);

export function computerKey(event: Pick<KeyboardEvent, "code" | "key">) {
  return event.code
    ? codes.indexOf(event.code)
    : event.key.length === 1
      ? shortcuts.indexOf(event.key.toLowerCase())
      : -1;
}

export type NoteEnd = (fast?: boolean) => void;
export type StartNote = (note: number, velocity: number) => NoteEnd;

// Each input owns its note-off, even when two controllers play the same pitch.
export function performanceKeys(start: StartNote, changed: () => void) {
  const voices = new Map<string, { note: number; end: NoteEnd; down: boolean; channel?: number }>();
  const pedals = new Set<number>();
  let hold = false;

  function stop(id: string, fast = false) {
    const voice = voices.get(id);
    if (!voice) return;
    voices.delete(id);
    voice.end(fast);
    changed();
  }
  function press(id: string, note: number, velocity = 1, channel?: number) {
    stop(id, true);
    const end = start(note, velocity);
    voices.set(id, { note, end, down: true, channel });
    changed();
  }
  function lift(id: string) {
    const voice = voices.get(id);
    if (!voice) return;
    voice.down = false;
    if (!hold && (voice.channel === undefined || !pedals.has(voice.channel))) stop(id);
  }
  function flush() {
    for (const [id, voice] of voices) if (!voice.down) lift(id);
  }
  function midi(data: Uint8Array) {
    if (data.length !== 3) return;
    const [status, note, value] = data;
    const channel = status & 15;
    const command = status & 0xf0;
    const id = "midi:" + channel + ":" + note;
    if (command === 0x90 && value > 0) press(id, note, value / 127, channel);
    else if (command === 0x80 || command === 0x90) lift(id);
    else if (command === 0xb0) {
      if (note === 64 || note === 121) {
        if (note === 64 && value >= 64) pedals.add(channel);
        else {
          pedals.delete(channel);
          flush();
        }
      } else if (note === 120 || note === 123) {
        pedals.delete(channel);
        for (const [key, voice] of voices) if (voice.channel === channel) stop(key, true);
      }
    }
  }
  function clear(source = "") {
    if (!source || source === "midi:") pedals.clear();
    for (const id of voices.keys()) if (id.startsWith(source)) stop(id, true);
  }
  return {
    press,
    lift,
    midi,
    clear,
    get hold() {
      return hold;
    },
    toggleHold() {
      hold = !hold;
      flush();
    },
    sounding: () => new Set(Array.from(voices.values(), (voice) => voice.note)),
  };
}
