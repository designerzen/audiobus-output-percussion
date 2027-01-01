# audiobus-output-percussion

A sample-free percussion synthesizer for the Web Audio API. Every drum is generated in real time, so there are no audio files to load. The package also includes per-voice customization, a studio GUI and a groove library. In Harmoneasy it powers Audiobus's drum kit output.

## Use the synth

```ts
import { PercussionSynth } from "audiobus-output-percussion"

const context = new AudioContext()
const synth = new PercussionSynth(context)

button.addEventListener("click", async () => {
	await context.resume()
	synth.trigger({ part: "kick", velocity: 0.9, triggerAt: context.currentTime })
})
```

Browsers only start audio after a user gesture, so resume the context from a click or key press. The second constructor argument is the destination node and defaults to `context.destination`.

`velocity` runs from 0 to 1 and `triggerAt` is a time on the context's clock. A hit can also set `open`, `lengthScale` and `tuningNote`. Call `allNotesOff()` to silence the kit and `destroy()` when finished with it.

## Shape the kit

```ts
synth.setKitPreset("909")
synth.setSnareReverb(0.2)

const saved = synth.exportPreset()
synth.importPreset(saved)
```

- Kit presets: `default`, `808`, `909`, `707`, `linn`, `acoustic` and `lofi`.
- `setVoiceCustomization(part, patch)` changes one drum. `resetVoiceCustomization(part)` restores it, or every drum when called without a part.
- `setCompressor(patch)` adjusts the master compressor.
- `exportPreset()` captures the kit, panning, snare reverb, compressor and voices. `importPreset()` accepts all or part of that snapshot.
- `onHit(listener)` reports each hit and returns a function that unsubscribes.

## Show the studio

`createDrumKitGui(host)` builds playable pads, a sound editor for each voice, a mixer and the master controls. The host supplies the synth, its settings and a way to play a part. It returns a handle whose `element` you add to the page and whose `dispose()` cleans up.

See [demo/studio.ts](demo/studio.ts) for a working host, and `DrumKitGuiHost` in [src/gui/drum-kit-gui.ts](src/gui/drum-kit-gui.ts) for the full contract.

## Entry points

The main entry exports the whole package. Narrower imports are available under `/synth`, `/presets`, `/recipes`, `/buffers`, `/dynamics`, `/stereo`, `/tuning`, `/compressor`, `/note-map` and `/gui`.

## Development

Requires Node.js 22.12 or later.

```sh
pnpm install
pnpm dev
pnpm type-check
pnpm test
pnpm build
```

The demo has two pages: the studio (`index.html`) and the Voice Lab (`voices.html`), which lists every drum. The build writes both to `site/`.

Kits named after a machine are tuned to recordings of it where they exist. `pnpm match <folder>` fits the synth's settings to a folder of recordings and writes `src/kits/measured-voices.ts`; the recordings themselves are never bundled. Run `pnpm levels` afterwards to balance the kits again.

Licensed under AGPL-3.0-or-later.
