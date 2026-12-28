import { getDrumKitPreset } from "../drum-kits.ts"
import { getPanGroupForPart } from "../percussion-stereo.ts"
import { PercussionSynth } from "../percussion-synth.ts"
import { getKitTuningNote } from "../percussion-tuning.ts"

const BUCKETS = 180
/** The hit lands here so the offline mix bus has settled first. */
const LEAD = 0.1
const MAX_SECONDS = 6
const ROOM_TAIL = 0.45
/** Quiet enough to stay clear of the output ceiling; the drawing is scaled back up. */
const PREVIEW_VOLUME = 0.2
/** Anything quieter than this, about -54 dB, is treated as silence at the end of a hit. */
const SILENCE = 0.002

export interface VoiceWaveform {
	/** SVG path in a 0–1 by -1–1 box, mirrored about the centre line. */
	readonly path: string
	readonly duration: number
	/** Loudest sample, 0–1 and above. */
	readonly peak: number
}

export interface VoicePreviewSettings {
	tuning: number
	decay: number
}

export function describeWaveform(samples: Float32Array, sampleRate: number): VoiceWaveform {
	let peak = 0
	let last = 0
	for (let index = 0; index < samples.length; index++) {
		const level = Math.abs(samples[index])
		peak = Math.max(peak, level)
		if (level > SILENCE) {
			last = index
		}
	}
	const length = Math.max(Math.ceil(sampleRate * 0.02), last + 1)
	const scale = peak > 0 ? 1 / peak : 0
	const tops: string[] = []
	const bottoms: string[] = []
	for (let bucket = 0; bucket < BUCKETS; bucket++) {
		const from = Math.floor((bucket * length) / BUCKETS)
		const to = Math.max(from + 1, Math.floor(((bucket + 1) * length) / BUCKETS))
		let low = 0
		let high = 0
		for (let index = from; index < to && index < samples.length; index++) {
			low = Math.min(low, samples[index])
			high = Math.max(high, samples[index])
		}
		const x = (bucket / (BUCKETS - 1)).toFixed(4)
		tops.push(`${x} ${(-Math.max(0.006, high * scale)).toFixed(3)}`)
		bottoms.push(`${x} ${Math.max(0.006, -low * scale).toFixed(3)}`)
	}
	return {
		path: `M${tops.join("L")}L${bottoms.reverse().join("L")}Z`,
		duration: length / sampleRate,
		peak
	}
}

/** Plays one hit through an identical offline synth, before the bus compressor and solo/mute. */
export async function renderVoiceWaveform(
	source: PercussionSynth,
	part: string,
	settings: Readonly<VoicePreviewSettings>
): Promise<VoiceWaveform> {
	const sampleRate = source.output.context.sampleRate
	const seconds = Math.min(
		MAX_SECONDS,
		source.getVoiceLength(part) * settings.decay * 1.15 + ROOM_TAIL
	)
	const context = new OfflineAudioContext(1, Math.ceil((LEAD + seconds) * sampleRate), sampleRate)
	const synth = new PercussionSynth(context as unknown as AudioContext)
	const snapshot = source.exportPreset()
	synth.setVolume(PREVIEW_VOLUME)
	synth.importPreset({
		...snapshot,
		stereoEnabled: false,
		compressor: { ...snapshot.compressor, compressorEnabled: false },
		voices: { [part]: { ...snapshot.voices[part], mute: false, solo: false } }
	})
	synth.trigger({
		part,
		velocity: 0.85,
		triggerAt: LEAD,
		lengthScale: settings.decay,
		tuningNote: getKitTuningNote(settings.tuning)
	})
	const buffer = await context.startRendering()
	synth.destroy()
	return describeWaveform(
		buffer
			.getChannelData(0)
			.subarray(Math.floor(LEAD * sampleRate))
			.map((sample) => sample / PREVIEW_VOLUME),
		sampleRate
	)
}

/** Renders waveforms one at a time in idle moments and only when a sound really changed. */
export class VoicePreviews {
	private readonly wanted = new Set<string>()
	private readonly rendered = new Map<string, { signature: string; waveform: VoiceWaveform }>()
	/** Parts whose newest waveform is on screen. */
	private readonly shown = new Set<string>()
	private running = false
	private disposed = false

	constructor(
		private readonly source: () => PercussionSynth | undefined,
		private readonly settings: () => VoicePreviewSettings,
		private readonly show: (part: string, waveform: VoiceWaveform) => void
	) {}

	request(part: string, first = false): void {
		if (typeof OfflineAudioContext === "undefined" || this.disposed) {
			return
		}
		if (first) {
			const rest = [...this.wanted].filter((other) => other !== part)
			this.wanted.clear()
			for (const other of [part, ...rest]) {
				this.wanted.add(other)
			}
		} else {
			this.wanted.add(part)
		}
		void this.run()
	}

	/** Forget what is on screen for these parts, because their elements were rebuilt. */
	forget(parts: Iterable<string>): void {
		for (const part of parts) {
			this.shown.delete(part)
		}
	}

	dispose(): void {
		this.disposed = true
		this.wanted.clear()
	}

	private async run(): Promise<void> {
		if (this.running) {
			return
		}
		this.running = true
		for (let next = this.next(); next; next = this.next()) {
			const synth = this.source()
			if (!synth) {
				break
			}
			const settings = this.settings()
			const { kitPreset, snareReverb, tuningSettings, room, masterTone, voices } =
				synth.exportPreset()
			const preset = getDrumKitPreset(kitPreset)
			const { mute: _mute, solo: _solo, pan: _pan, ...sound } = voices[next] ?? {}
			const signature = JSON.stringify([
				(preset.character || next in preset.voices) && kitPreset,
				getPanGroupForPart(next) === "snare" && snareReverb,
				tuningSettings,
				room,
				masterTone,
				settings,
				sound
			])
			const known = this.rendered.get(next)
			if (known?.signature === signature) {
				if (!this.shown.has(next)) {
					this.shown.add(next)
					this.show(next, known.waveform)
				}
			} else {
				try {
					const waveform = await renderVoiceWaveform(synth, next, settings)
					if (this.disposed) {
						return
					}
					this.rendered.set(next, { signature, waveform })
					this.shown.add(next)
					this.show(next, waveform)
				} catch (error) {
					console.warn(`Could not draw ${next}`, error)
				}
				// Yield so a drag stays smooth while the queue drains.
				await new Promise((resolve) => setTimeout(resolve, 0))
			}
		}
		this.running = false
	}

	private next(): string | undefined {
		const [part] = this.wanted
		if (part !== undefined) {
			this.wanted.delete(part)
		}
		return part
	}
}

const SVG = "http://www.w3.org/2000/svg"

/** An SVG waveform that takes its colour from CSS, so it follows the theme. */
export function createWaveform(className: string): {
	element: SVGSVGElement
	set(waveform: VoiceWaveform): void
} {
	const element = document.createElementNS(SVG, "svg")
	element.setAttribute("class", className)
	element.setAttribute("viewBox", "0 -1 1 2")
	element.setAttribute("preserveAspectRatio", "none")
	element.setAttribute("aria-hidden", "true")
	const path = document.createElementNS(SVG, "path")
	element.append(path)
	return { element, set: (waveform) => path.setAttribute("d", waveform.path) }
}