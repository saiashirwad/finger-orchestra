# Finger Orchestra

An eight-voice WebGPU instrument. All three models synthesize sound from scratch on the GPU. Only your input triggers notes.

## Play

Run `npm ci` and `npm run dev` with Node 24 or later. Open the local URL in a WebGPU browser. Use `npm run check` for formatting, lint, tests, strict TypeScript and the production build.

- Use a MIDI controller or the Z–M and Q–I rows. Press the backtick key to toggle the mixer, which also provides the on-screen keyboard and settings.
- Drag a family dial up or right to raise its level. Hold Shift for fine adjustments. Each instrument also has a fader, M for mute and S for solo. Multiple solos can play together. Double-click a level to reset it.
- Assign instruments to the full chord, top note, bass note, or inner notes. Inner plays both notes of a pair. Single notes reach every unmuted part. The mod wheel adjusts expression. Hall sets the amount of room sound.
- In Quartet, play a note and drag toward a label to blend instruments. Click a name to isolate it. The center balances all four. The mod wheel controls bow pressure. The canvas never triggers notes.
- Choose Felt in settings to restore the hammer model. Drag horizontally for strike position and vertically for felt hardness. The mod wheel controls hardness.
- Open settings for volume, stiffness, coupling, body, sustain, damping and MIDI device selection. MIDI connects automatically when supported and permitted. Some browsers require a click to enable audio.
- Escape releases all notes. Keep the tab in the foreground during playback.

## Conduct

Select the camera icon in the upper right to track your left hand while playing notes on MIDI or the computer keyboard. Raise your palm for more volume or lower it to play more quietly. The mirrored camera fills the screen. Fingertip gauges show the mapped parameter values. The tracker checks both hands, ignores the right hand and waits for three confident left-hand detections before responding. Only the preview is mirrored. The conductor cannot trigger, transpose or release notes.

A worker runs [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js) locally using the [bundled model](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task). TypeGPU applies expression to the physical model. The twelve peaks show the strength of each section’s vibrating modes before hall processing. No microphone is requested. Frames stay on the device. Losing sight of the hand for 200 ms restores normal dynamics. Stop camera, switching to Mixer or hiding the tab ends the camera stream. Escape closes the mappings panel first, then stops the camera on a second press.

### Gesture mappings

Open the sliders icon beside the camera. Each meter shows the raw gesture input. Expand a row to select a target, set its output range, invert it, adjust the response curve or smooth it over time. Use **Add parameter** to layer more targets on that gesture. Remove all targets with × to disable a gesture. Two inputs mapped to the same destination contribute equally.

The default **Fingertips** preset assigns index to strings, middle to woodwinds and ring to brass. Curl a finger to turn its section down. Hand height controls overall volume and a closed fist mutes the orchestra. The previous layout is available under **Five fingers**. If a different preset was already active, choose **Fingertips** from the sliders menu.

The original **Conductor** preset uses these mappings.

| Left hand                         | Effect                                                                     |
| --------------------------------- | -------------------------------------------------------------------------- |
| Height                            | Lift for louder dynamics                                                   |
| Horizontal position               | Move from strings on the left toward brass on the right                    |
| Finger openness                   | Open for a brighter tone                                                   |
| Thumb and index pinch             | Increase vibrato depth                                                     |
| Wrist rotation                    | Change string bow pressure                                                 |
| Camera distance                   | Bring the palm closer for a wetter hall                                    |
| Speed                             | Sharpen attacks and shorten releases                                       |
| Downbeat after an upward movement | Accent held notes                                                          |
| Closed fist for 120 ms            | Silence the orchestra, including the hall tail. Open to restore held notes |

Distance is estimated from palm size, and rotation uses the relative depth of the knuckles. Family level mappings multiply the mixer faders. Mute switches at 50% of its mapped range. **Crescendo** links height to dynamics, brightness and brass level. **Essentials** retains height, openness and downbeats. Edits persist in this browser until you switch presets. Use **Save as** to keep a named copy before switching.

## Orchestra

Twelve desks cover bowed strings, woodwinds and brass. Each family level multiplies the individual faders. Solo and mute preserve the note assignments. Notes outside a section’s range move by octaves. The host assigns pitches and routes notes to sections. TypeGPU runs the synthesis at 48 kHz. No recordings or impulse responses are loaded.

Each note has four player paths per section. A fractional-delay line returns a filtered wave to a simplified bow, jet, reed or lip driver. Each path excites up to 32 damped resonances with persistent state. Releasing the key stops the drive and lets stored energy decay. The mix uses section-specific radiation curves, stereo positions, performance timing, pitch drift and vibrato. Eight filtered delay lines scatter reflections between channels on the GPU.

The radiation gains in `src/radiation.ts` were calibrated offline using 114 sustained notes from [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) (CC0). Each section has 32 multipliers derived from the median relative harmonic level differences between reference notes and model output. The app contains no recorded sound.

This is a reduced physical model. The fundamental period and player motion are prescribed, so the model does not predict bow slip or reed oscillation from first principles. Eight held keys across twelve sections allocate 384 wave paths and 12,288 modal slots. Modes above 20 kHz and idle keys are skipped.

## Extend

The UI lives in `src/main.ts`. Replace `src/canvas.ts` to try a new visual or interaction without touching the synth. It receives the instrument settings and stereo blocks for drawing. Each note adds a pulse to a particle field. Stereo level and changes between samples drive its size and twist. The field is a stylized visualization.

The quartet uses a modal approximation of a bowed string. Each instrument has its own attack, air and wood resonances, bridge response, and register. For a given input note, violin sounds an octave higher, viola at written pitch, cello an octave lower and double bass two octaves lower. Each voice runs all four instruments continuously so a held note can move between them. See `src/quartet.ts` for the sound profiles and blend weights.

The headless entry point is `createInstrument()` in `src/instrument.ts`. Call `start(note, velocity)` with a MIDI note number and normalized velocity. Keep the returned function to release the note. Await `render()` sequentially for blocks of 512 samples per channel at 48 kHz, left first, then right. Call `destroy()` to release GPU resources.

`src/voices.ts` handles note allocation and gate events. `src/silkwood.ts` models the strike, string resonances and damping in TypeGPU, with 64 harmonics and eight modes per harmonic per voice. `src/stereo.ts` sums the 4,096 modes to stereo on the GPU. Web Audio schedules playback and controls output volume.

## Deployment

Run `npm run deploy` with Alchemy authenticated to the Cloudflare account for texoport.in. The production stack in [alchemy.run.ts](alchemy.run.ts) builds Finger Orchestra and publishes `dist` to [fingorchestra.texoport.in](https://fingorchestra.texoport.in).
