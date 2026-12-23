import type { VoiceCustomization } from "../percussion-types.ts"
import {
	getVoiceParameters,
	VOICE_CHANNEL_LIMITS,
	type VoiceChannelKey,
	type VoiceParameterSpec
} from "../voice-parameters.ts"
import type { DrumPanel, DrumStudio } from "./drum-kit-gui.ts"
import { getDrumPad, getVoiceHue } from "./drum-pads.ts"
import { createButton, createSlider, createToggle, make } from "./gadgets.ts"
import { EVENT_CLICK } from "./gui-events.ts"
import { createWaveform, type VoiceWaveform } from "./voice-preview.ts"

const STRIKES = [
	["Soft", 45],
	["Medium", 90],
	["Hard", 127]
] as const

/** Display settings for the channel strip; limits are shared with the engine. */
interface ChannelSpec {
	key: VoiceChannelKey
	label: string
	step: number
	scale: number
	unit?: string
	description: string
}

const CHANNEL: readonly ChannelSpec[] = [
	{
		key: "level",
		label: "Level",
		step: 1,
		scale: 100,
		unit: "%",
		description: "100% is the kit's own balance."
	},
	{
		key: "tuning",
		label: "Tune",
		step: 0.5,
		scale: 1,
		unit: "st",
		description: "Semitones up or down."
	},
	{
		key: "decay",
		label: "Decay",
		step: 5,
		scale: 100,
		unit: "%",
		description: "100% is the sound's own length."
	},
	{
		key: "tone",
		label: "Tone",
		step: 1,
		scale: 100,
		description: "Below zero darkens the sound; above zero thins it."
	},
	{
		key: "pan",
		label: "Pan",
		step: 1,
		scale: 100,
		description: "Below zero is left; above zero is right."
	}
]

/** Randomise keeps pitches, times and resonances within this many octaves of the kit's value. */
const RANDOM_OCTAVES = 0.7
/** Other settings move by up to this share of their range. */
const RANDOM_RANGE = 0.3

const round = (value: number, step: number) => Number((Math.round(value / step) * step).toFixed(6))

function randomParameter({ min, max, step, unit }: VoiceParameterSpec, centre: number): number {
	const swing = Math.random() * 2 - 1
	const value =
		unit === "Hz" || unit === "ms" || unit === "Q"
			? centre * 2 ** (swing * RANDOM_OCTAVES)
			: centre + swing * RANDOM_RANGE * (max - min)
	return Math.min(max, Math.max(min, round(value, step)))
}

interface ParameterSlider {
	key: VoiceParameterSpec["key"] | VoiceChannelKey
	label: string
	min: number
	max: number
	step: number
	scale?: number
	unit?: string
	description?: string
	/** The kit's own value, in engine units, used until the drum is customised. */
	home(): number
}

export interface SoundPanel extends DrumPanel {
	show(part: string): void
	setWaveform(waveform: VoiceWaveform): void
	flash(): void
}

/** Everything about one drum: its picture, how it sits in the kit, and how it is synthesised. */
export function createSoundPanel(studio: DrumStudio): SoundPanel {
	const { host, signal } = studio
	const { synth } = host
	const element = make("div", "ds-sound")
	element.dataset.hue = ""
	let refreshers: Array<() => void> = []
	let part = ""
	let duration = 0.3

	const name = make("h3", "ds-sound-name")
	const facts = make("p", "ds-facts")
	const cursor = make("span", "ds-wave-cursor")
	const waveform = createWaveform("ds-wave-shape")
	const wave = make("button", "ds-wave", waveform.element, cursor)
	wave.type = "button"
	wave.addEventListener(EVENT_CLICK, () => studio.play(part, 100), { signal })

	const edit = (patch: Partial<VoiceCustomization>) => {
		synth?.setVoiceCustomization(part, patch)
		studio.voiceEdited(part)
	}

	const createParameterSlider = (options: ParameterSlider): HTMLElement => {
		const { key, label, min, max, step, scale = 1, unit, description, home } = options
		const custom = () => synth?.getVoiceCustomization(part)[key]
		const slider = createSlider({
			label,
			description,
			unit,
			value: (custom() ?? home()) * scale,
			min: min * scale,
			max: max * scale,
			step: step * scale,
			onInput(value) {
				edit({ [key]: value / scale })
				mark()
			},
			onCommit: studio.commit,
			onReset() {
				edit({ [key]: undefined })
				refresh()
				studio.commit()
			}
		})
		const mark = () => slider.element.toggleAttribute("data-edited", custom() !== undefined)
		const refresh = () => {
			slider.set((custom() ?? home()) * scale)
			mark()
		}
		refreshers.push(refresh)
		mark()
		return slider.element
	}

	const channelSliders = () =>
		CHANNEL.map(({ step, ...spec }) => {
			const { min, max, initial } = VOICE_CHANNEL_LIMITS[spec.key]
			return createParameterSlider({
				...spec,
				min,
				max,
				step: step / spec.scale,
				home: () => (spec.key === "pan" ? (synth?.getKitPan(part) ?? 0) : initial)
			})
		})
	const synthesisSliders = () =>
		getVoiceParameters(part).map((spec) =>
			createParameterSlider({
				...spec,
				home: () => synth?.getVoiceDefaults(part)[spec.key] ?? spec.min
			})
		)

	const createGroup = (title: string, controls: HTMLElement[]) => {
		const section = make(
			"section",
			"ds-group",
			make("h4", "", title),
			make("div", "ds-params", ...controls)
		)
		section.setAttribute("aria-label", title)
		return section
	}

	const createVoiceToggle = (key: "mute" | "solo", text: string, drum: string) => {
		const read = () => Boolean(synth?.getVoiceCustomization(part)[key])
		const control = createToggle(
			text,
			read(),
			(on) => {
				edit({ [key]: on || undefined })
				studio.commit()
			},
			`${text} ${drum}`
		)
		refreshers.push(() => control.set(read()))
		return control.element
	}

	const sync = () => {
		for (const refresh of refreshers) {
			refresh()
		}
	}

	const randomise = () => {
		const defaults = synth?.getVoiceDefaults(part) ?? {}
		edit({
			tuning: round(Math.random() * 8 - 4, 0.5),
			decay: round(0.7 + Math.random() * 0.8, 0.05),
			...Object.fromEntries(
				getVoiceParameters(part).map((spec) => [
					spec.key,
					randomParameter(spec, defaults[spec.key] ?? spec.min)
				])
			)
		})
		sync()
		studio.commit()
		studio.play(part, 100)
	}

	const reset = () => {
		synth?.resetVoiceCustomization(part)
		studio.voiceEdited(part)
		sync()
		studio.commit()
	}

	return {
		element,
		sync,
		show(next) {
			part = next
			refreshers = []
			const pad = getDrumPad(part)
			const drum = pad?.name ?? part
			name.textContent = drum
			facts.textContent = `MIDI ${pad?.note ?? "–"}`
			wave.setAttribute("aria-label", `Play ${drum}`)
			element.style.setProperty("--ds-hue", String(getVoiceHue(part)))
			const head = make("div", "ds-sound-head", make("div", "ds-sound-title", name, facts))
			const row = make(
				"div",
				"ds-row",
				make(
					"div",
					"ds-cluster",
					...STRIKES.map(([text, velocity]) =>
						createButton(text, () => studio.play(part, velocity), signal)
					)
				)
			)
			element.replaceChildren(head, wave, row)
			if (!synth) {
				wave.hidden = true
				element.append(
					make(
						"p",
						"ds-hint",
						"This kit plays through another device, which shapes the sound itself."
					)
				)
				return
			}
			head.append(
				make(
					"div",
					"ds-cluster",
					createButton("Randomise", randomise, signal, "quiet"),
					createButton("Reset sound", reset, signal, "quiet")
				)
			)
			row.append(
				make(
					"div",
					"ds-cluster",
					createVoiceToggle("mute", "Mute", drum),
					createVoiceToggle("solo", "Solo", drum)
				)
			)
			element.append(
				make(
					"div",
					"ds-groups",
					createGroup("In the kit", channelSliders()),
					createGroup("Synthesis", synthesisSliders())
				)
			)
		},
		setWaveform(shape) {
			waveform.set(shape)
			duration = shape.duration
			const time =
				duration >= 1 ? `${duration.toFixed(2)} s` : `${Math.round(duration * 1000)} ms`
			const peak =
				shape.peak > 0 ? `${(20 * Math.log10(shape.peak)).toFixed(1)} dB peak` : "silent"
			facts.textContent = `MIDI ${getDrumPad(part)?.note ?? "–"} · ${time} · ${peak}`
		},
		flash() {
			if (
				typeof cursor.animate !== "function" ||
				matchMedia("(prefers-reduced-motion: reduce)").matches
			) {
				return
			}
			for (const animation of cursor.getAnimations()) {
				animation.finish()
			}
			cursor.animate(
				[
					{ transform: "translateX(0)", opacity: 1 },
					{ transform: "translateX(100%)", opacity: 1 }
				],
				{ duration: duration * 1000, easing: "linear" }
			)
		}
	}
}