# Finger Orchestra

[Play in your browser](https://fingorchestra.texoport.in) · Requires WebGPU

Play notes on a MIDI or computer keyboard and conduct twelve orchestral sections with your left hand. [TypeGPU](https://typegpu.xyz/) synthesizes the sound in real time. The camera is optional.

## Play your first chord

1. Click the page to enable audio. MIDI connects automatically when permitted. On a computer keyboard, hold **Z + C + B** for a C major chord.
2. Select the camera icon and raise your open left hand. The three fingertip gauges show how much of each instrument family you’re letting through.
3. Keep holding the chord and curl your middle and ring fingers. You’ll hear the strings on their own. Slowly straighten those fingers to bring the woodwinds and brass back in.

| Left hand                | Default control                 |
| ------------------------ | ------------------------------- |
| Raise or lower your palm | Overall volume                  |
| Index finger             | Strings                         |
| Middle finger            | Woodwinds                       |
| Ring finger              | Brass                           |
| Close your fist          | Mute until you reopen your hand |

The **sliders** beside the camera let you remap gestures and save presets in your browser. Select **Fingertips** to restore the table above.

[MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js) tracks your left hand locally. Camera frames stay on your device. The app never requests microphone access.

## Keyboard and mixer

- **Z–M** and **Q–I** play two octaves. The intervening keys play sharps and flats. **Esc** releases held notes.
- Press the **backtick** key to switch between conducting and the mixer. Opening the mixer stops the camera.
- In the mixer, adjust individual instruments, mute or solo sections, and assign them to the full chord or its top, inner or bass notes.
- Open **Settings** in the mixer to choose a MIDI input or try **Quartet** and **Felt**. Drag on the canvas to blend four bowed instruments or adjust hammer position and hardness.

## How the sound works

The [orchestra model](src/orchestra.ts) supports eight simultaneous notes. Each note can drive four simulated players in each of twelve sections. Each player excites up to 32 resonances, for **12,288 vibration modes** at full polyphony. The model uses simplified bow, air jet, reed and lip motion. Pitch and player motion are prescribed.

The GPU [mixes the voices and simulates room reflections](src/stereo.ts) at 48 kHz. [Web Audio](src/instrument.ts) schedules the result in blocks of 512 samples per channel, about 10.7 ms each. The twelve peaks on screen show each section’s vibration strength before reverb.

The [tone calibration](src/radiation.ts) uses harmonic measurements from 114 sustained notes in [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) (CC0). The instrument synthesizes every note without playing back recordings.

## Run locally

Use Node.js 24 or later and a browser with WebGPU enabled.

```sh
npm ci
npm run dev
```

Open the URL Vite prints, usually [localhost:5181](http://localhost:5181). Use localhost or HTTPS for camera and MIDI access.

- `npm run check` runs formatting checks, lint, tests, TypeScript and the production build.
- `npm run build` writes the static site to `dist/`.
- `npm run deploy` publishes through [Alchemy](alchemy.run.ts). The checked-in configuration targets the production Cloudflare account and domain. Change the stack name, Worker name and domain before deploying your own copy.
