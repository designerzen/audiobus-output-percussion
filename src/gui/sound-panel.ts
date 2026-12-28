import type { VoiceCustomization } from "../percussion-types.ts"
import {
	getVoiceParameters,
	VOICE_CHANNEL_LIMITS,
	type VoiceChannelKey,
	type VoiceParameterSpec
} from "../voice-parameters.ts"
import { getVoiceVoicings } from "../voice-voicings.ts"
import type { DrumPanel, DrumStudio } from "./drum-kit-gui.ts"
import { getDrumPad, getVoiceHue } from "./drum-pads.ts"
import { createButton, createSelect, createSlider, createToggle, make } from "./gadgets.ts"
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
		key: "fineTuning",
		label: "Fine tune",
		step: 1,
		scale: 1,
		unit: "ct",
		description: "Micro-tuning in cents (-100 to +100)."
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
	},
	{
		key: "saturation",
		label: "Drive",
		step: 1,
		scale: 100,
		unit: "%",
		description: "Per-drum analog saturation and harmonic grit."
	},
	{
		key: "roomSend",
		label: "Room send",
		step: 1,
		scale: 100,
		unit: "%",
		description: "Sends this drum into the shared stereo room ambience."
	},
	{
		key: "punch",
		label: "Punch",
		step: 1,
		scale: 100,
		unit: "%",
		description: "Above zero sharpens the transient attack; below zero softens it."
	},
	{
		key: "velocitySensitivity",
		label: "Velocity sens",
		step: 1,
		scale: 100,
		unit: "%",
		description: "How strongly hit velocity changes loudness."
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

/** Everything about one drum: its picture, curated voicings, how it sits in the kit, and how it is synthesised. */
export function createSoundPanel(studio: DrumStudio): SoundPanel {
	const { host, signal } = studio
	const { synth } = host
	const element = make("div", "ds-sound")
	element.dataset.hue = ""
	let refreshers: Array<() => void> = []
	let part = ""
	let duration = 0.3
	let lastShape: VoiceWaveform | undefined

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

	const updateFacts = () => {
		const pad = getDrumPad(part)
		const pieces: string[] = [`MIDI ${pad?.note ?? "–"}`]
		const hz = synth?.getEffectivePartFrequency(part, host.getOptions().tuning)
		if (hz !== undefined) {
			pieces.push(`${hz.toFixed(1)} Hz`)
		}
		if (lastShape) {
			const time =
				lastShape.duration >= 1
					? `${lastShape.duration.toFixed(2)} s`
					: `${Math.round(lastShape.duration * 1000)} ms`
			const peak =
				lastShape.peak > 0
					? `${(20 * Math.log10(lastShape.peak)).toFixed(1)} dB peak`
					: "silent"
			pieces.push(time, peak)
		}
		facts.textContent = pieces.join(" · ")
	}

	const createParameterSlider = (options: ParameterSlider): HTMLElement => {
		const { key, label, min, max, step, scale = 1, unit, description, home } = options
		const custom = () => synth?.getVoiceCustomization(part)[key]
		const slider = createSlider({
			label,
			name: "voice-" + key,
			description,
			unit,
			value: (custom() ?? home()) * scale,
			min: min * scale,
			max: max * scale,
			step: step * scale,
			onInput(value) {
				edit({ [key]: value / scale })
				mark()
				updateFacts()
			},
			onCommit: studio.commit,
			onReset() {
				edit({ [key]: undefined })
				refresh()
				updateFacts()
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
	const synthesisSliders = (parameters: readonly VoiceParameterSpec[]) =>
		parameters.map((spec) =>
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
		updateFacts()
	}

	const randomise = () => {
		const defaults = synth?.getVoiceDefaults(part) ?? {}
		edit({
			tuning: round(Math.random() * 8 - 4, 0.5),
			fineTuning: round(Math.random() * 40 - 20, 1),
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
			lastShape = undefined
			refreshers = []
			const pad = getDrumPad(part)
			const drum = pad?.name ?? part
			name.textContent = drum
			updateFacts()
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

			const voicings = getVoiceVoicings(part)
			if (voicings.length > 0) {
				const voicingAbout = make(
					"p",
					"ds-about",
					"Choose a curated voicing or sculpt below."
				)
				const voicingSelect = createSelect(
					"Sound preset",
					[
						{ name: "Kit default", value: "kit-default" },
						{ name: "Custom", value: "custom", disabled: true },
						...voicings.map(({ id, title }) => ({ name: title, value: id }))
					],
					"kit-default",
					(value) => {
						if (value === "kit-default") {
							reset()
							voicingAbout.textContent = "Back to the kit's own sound for this drum."
							return
						}
						const preset = voicings.find((v) => v.id === value)
						if (!preset) {
							return
						}
						const { mute, solo } = synth.getVoiceCustomization(part)
						synth.resetVoiceCustomization(part)
						synth.setVoiceCustomization(part, {
							...preset.patch,
							...(mute ? { mute } : {}),
							...(solo ? { solo } : {})
						})
						studio.voiceEdited(part)
						voicingAbout.textContent = preset.description
						sync()
						studio.commit()
						studio.play(part, 100)
					}
				)
				const syncVoicing = () => {
					const {
						mute: _mute,
						solo: _solo,
						level: _level,
						...settings
					} = synth.getVoiceCustomization(part)
					const keys = Object.keys(settings) as (keyof typeof settings)[]
					const match = voicings.find(
						(v) =>
							// Moving the fader keeps the voicing.
							Object.keys(v.patch).filter((key) => key !== "level").length ===
								keys.length && keys.every((key) => v.patch[key] === settings[key])
					)
					voicingSelect.set(match?.id ?? (keys.length ? "custom" : "kit-default"))
					voicingAbout.textContent =
						match?.description ??
						(keys.length
							? "Custom sound. Double-click a slider to restore its kit setting."
							: "Choose a voicing or adjust the controls below.")
				}
				refreshers.push(syncVoicing)
				syncVoicing()
				element.append(make("div", "ds-preset-row", voicingSelect.element, voicingAbout))
			}

			const params = getVoiceParameters(part)
			const crunch = ["drive", "crunchMix", "crunchTone", "bite", "wireTension", "crackLevel"]
			const snare = params.some((spec) => spec.key === "bite")
			if (snare) {
				const controls = params.filter((spec) => crunch.includes(spec.key))
				controls.sort((a, b) => crunch.indexOf(a.key) - crunch.indexOf(b.key))
				element.append(createGroup("Crunch & snap", synthesisSliders(controls)))
			}
			element.append(
				make(
					"div",
					"ds-groups",
					createGroup("In the kit", channelSliders()),
					createGroup(
						"Synthesis",
						synthesisSliders(
							params.filter((spec) => !snare || !crunch.includes(spec.key))
						)
					)
				)
			)
		},
		setWaveform(shape) {
			lastShape = shape
			waveform.set(shape)
			duration = shape.duration
			updateFacts()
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