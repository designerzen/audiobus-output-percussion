import {
	DEFAULT_DRUM_KIT_PRESET,
	DEFAULT_PERCUSSION_PANNING_PRESET,
	getKitTuningNote,
	PercussionSynth,
	type DrumKitGuiOptions
} from "../index.ts"

/** The kit both demo pages play: one synth, its settings, and audio that waits for a gesture. */
export function createDemoKit() {
	const context = new AudioContext()
	const synth = new PercussionSynth(context)
	const changes = new EventTarget()
	const options: DrumKitGuiOptions = {
		volume: 0.72,
		tuning: 0,
		decay: 1,
		snareReverb: 0.2,
		panningPreset: DEFAULT_PERCUSSION_PANNING_PRESET,
		kitPreset: DEFAULT_DRUM_KIT_PRESET
	}
	const configure = (patch: Partial<DrumKitGuiOptions>) => {
		Object.assign(options, patch)
		synth.setVolume(options.volume)
		synth.setSnareReverb(options.snareReverb)
		synth.setPanningPreset(options.panningPreset)
		synth.setKitPreset(options.kitPreset)
		changes.dispatchEvent(new Event("change"))
	}
	configure({})

	/** Browsers only start audio inside a tap, click or key press. */
	const resume = async () => {
		if (context.state !== "running") {
			await context.resume()
		}
	}
	return {
		context,
		synth,
		options,
		configure,
		resume,
		onChange: (listener: () => void, signal?: AbortSignal) =>
			changes.addEventListener("change", listener, { signal }),
		async play(part: string, velocity: number) {
			await resume()
			synth.trigger({
				part,
				velocity: Math.min(1, velocity / 127),
				triggerAt: context.currentTime,
				lengthScale: options.decay,
				tuningNote: getKitTuningNote(options.tuning)
			})
		}
	}
}

export type DemoKit = ReturnType<typeof createDemoKit>