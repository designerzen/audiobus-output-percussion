import type { PercussionSynth } from "../percussion-synth.ts"
import type { VoiceCustomization } from "../percussion-types.ts"
import type { DrumPanel, DrumStudio } from "./drum-kit-gui.ts"
import { getVoiceHue, type DrumPadDefinition } from "./drum-pads.ts"
import { VOICE_CHANNEL_LIMITS } from "../voice-parameters.ts"
import { createButton, createSegmented, createSlider, createToggle, make } from "./gadgets.ts"

const modes = [
	{ name: "Level", value: "level" },
	{ name: "Pan", value: "pan" },
	{ name: "Room", value: "roomSend" },
	{ name: "Drive", value: "saturation" }
] as const

export interface MixerPanel extends DrumPanel {
	show(pads: readonly DrumPadDefinition[]): void
}

/** Change one mix parameter across the whole pad group. */
export function createMixerPanel(studio: DrumStudio, synth: PercussionSynth): MixerPanel {
	const element = make("div", "ds-mixer")
	element.setAttribute("role", "group")
	element.setAttribute("aria-label", "Drum mixer")
	let mode: (typeof modes)[number]["value"] = "level"
	let group: readonly DrumPadDefinition[] = []
	const strips = make("div", "ds-strips")
	const selector = createSegmented("Mix parameter", modes, mode, (value) => {
		const next = modes.find((item) => item.value === value)
		if (next && next.value !== mode) {
			mode = next.value
			show(group)
		}
	})
	const clear = (key: "mute" | "solo") => {
		for (const [part, voice] of Object.entries(synth.getAllVoiceCustomizations())) {
			if (voice[key]) {
				synth.setVoiceCustomization(part, { [key]: undefined })
			}
		}
		studio.commit()
	}
	element.append(
		selector.element,
		make(
			"div",
			"ds-cluster",
			createButton("Unmute all", () => clear("mute"), studio.signal, "quiet"),
			createButton("Clear solos", () => clear("solo"), studio.signal, "quiet")
		),
		strips
	)
	let refreshers: Array<() => void> = []

	const createStrip = ({ part, name }: DrumPadDefinition) => {
		const custom = () => synth.getVoiceCustomization(part)
		const key = mode
		const { min, max, initial } = VOICE_CHANNEL_LIMITS[key]
		const readLevel = () =>
			(custom()[key] ?? (key === "pan" ? synth.getKitPan(part) : initial)) * 100
		const edit = (patch: Partial<VoiceCustomization>) => {
			synth.setVoiceCustomization(part, patch)
			studio.voiceEdited(part)
		}
		const fader = createSlider({
			label: name,
			name: part + "-" + key,
			value: readLevel(),
			min: min * 100,
			max: max * 100,
			step: 1,
			unit: "%",
			onInput: (value) => edit({ [key]: value / 100 }),
			onCommit: studio.commit,
			onReset() {
				edit({ [key]: undefined })
				studio.commit()
			}
		})
		const createStripToggle = (key: "mute" | "solo", letter: string, label: string) => {
			const control = createToggle(
				letter,
				Boolean(custom()[key]),
				(on) => {
					edit({ [key]: on || undefined })
					studio.commit()
				},
				`${label} ${name}`
			)
			refreshers.push(() => control.set(Boolean(custom()[key])))
			return control.element
		}
		const strip = make(
			"div",
			"ds-strip",
			fader.element,
			make(
				"div",
				"ds-strip-switches",
				createStripToggle("mute", "M", "Mute"),
				createStripToggle("solo", "S", "Solo")
			)
		)
		strip.dataset.hue = ""
		strip.style.setProperty("--ds-hue", String(getVoiceHue(part)))
		refreshers.push(() => {
			fader.set(readLevel())
			strip.dataset.selected = String(part === studio.selected())
		})
		return strip
	}

	const sync = () => {
		for (const refresh of refreshers) {
			refresh()
		}
	}
	const show = (pads: readonly DrumPadDefinition[]) => {
		group = pads
		refreshers = []
		strips.replaceChildren(...pads.map(createStrip))
		sync()
	}
	return { element, sync, show }
}