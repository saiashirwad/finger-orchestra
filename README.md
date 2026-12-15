# Silkwood

A standalone, eight-voice felt-string instrument for WebGPU. There are no samples, backing tracks or automatic notes.

## Play

Run `npm ci` and `npm run dev` with Node 24 or later. Open the local URL in a WebGPU browser. Use `npm run check` for formatting, lint, tests, strict TypeScript and the production build.

- Use a MIDI controller or the Z–M and Q–I rows. The keyboard icon opens a playable two-octave keyboard with octave and hold controls.
- Drag horizontally to move the strike point and vertically to change felt hardness. The mod wheel also controls hardness. The canvas never triggers a note.
- Open settings for volume, stiffness, coupling, body, sustain, damping and MIDI device selection. MIDI connects automatically when supported and permitted. Some browsers require a click to enable audio.
- Escape releases all notes. Keep the tab in the foreground during playback.

## Extend

The UI lives in `src/main.ts`. Replace `src/canvas.ts` to try a new visual or interaction without touching the synth. It receives the instrument settings and stereo blocks for drawing. The ribbon is a stylized response to the audio, not a physical displacement plot.

The headless entry point is `createInstrument()` in `src/instrument.ts`. Call `start(note, velocity)` with a MIDI note number and normalized velocity. Keep the returned function to release the note. Await `render()` sequentially for blocks of 512 samples per channel at 48 kHz, left first, then right. Call `destroy()` to release GPU resources.

`src/voices.ts` handles note allocation and gate events. `src/silkwood.ts` models the strike, string resonances and damping in TypeGPU, with 64 harmonics and eight modes per harmonic per voice. `src/stereo.ts` sums the 4,096 modes to stereo on the GPU. Web Audio schedules playback and controls output volume.
