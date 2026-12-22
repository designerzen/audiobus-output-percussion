import type { PercussionSynth } from "../percussion-synth.ts"
import type { VoiceCustomization } from "../percussion-types.ts"
import type { DrumPanel, DrumStudio } from "./drum-kit-gui.ts"
import { getVoiceHue, type DrumPadDefinition } from "./drum-pads.ts"
import { createSlider, createToggle, make } from "./gadgets.ts"

export interface MixerPanel extends DrumPanel {
	show(pads: readonly DrumPadDefinition[]): void
}

/** A level, mute and solo for every drum in the open pad group. */
export function createMixerPanel(studio: DrumStudio, synth: PercussionSynth): MixerPanel {
	const element = make("div", "ds-mixer")
	element.setAttribute("role", "group")
	element.setAttribute("aria-label", "Levels")
	let refreshers: Array<() => void> = []

	const createStrip = ({ part, name }: DrumPadDefinition) => {
		const custom = () => synth.getVoiceCustomization(part)
		const readLevel = () => (custom().level ?? 1) * 100
		const edit = (patch: Partial<VoiceCustomization>) => {
			synth.setVoiceCustomization(part, patch)
			studio.voiceEdited(part)
		}
		const fader = createSlider({
			label: name,
			value: readLevel(),
			min: 0,
			max: 200,
			step: 1,
			unit: "%",
			onInput: (value) => edit({ level: value / 100 }),
			onCommit: studio.commit,
			onReset() {
				edit({ level: undefined })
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
	return {
		element,
		sync,
		show(pads) {
			refreshers = []
			element.replaceChildren(...pads.map(createStrip))
			sync()
		}
	}
}