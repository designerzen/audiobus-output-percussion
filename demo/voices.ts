import {
	createWaveform,
	DRUM_PAD_GROUPS,
	EXTENDED_DRUM_PADS,
	getVoiceHue,
	isKitTuningPresetId,
	isTuningTemperamentId,
	KIT_TUNING_PRESETS,
	TUNING_TEMPERAMENTS,
	VoicePreviews,
	type DrumPadDefinition,
	type VoiceWaveform
} from "../index.ts"
import { installDrumKitStyle } from "../src/gui/drum-kit-style.ts"
import {
	createButton,
	createSegmented,
	createSelect,
	createSlider,
	make
} from "../src/gui/gadgets.ts"
import { createKitPicker } from "../src/gui/kit-picker.ts"
import { createDemoKit } from "./kit.ts"

const ALL = "all"
const STRIKES = [
	["Soft", 45],
	["Medium", 90],
	["Hard", 127]
] as const

installDrumKitStyle()
const kit = createDemoKit()
const { signal } = new AbortController()
const waveforms = new Map<string, (waveform: VoiceWaveform) => void>()
const previews = new VoicePreviews(
	() => kit.synth,
	() => ({ tuning: kit.options.tuning, decay: kit.options.decay }),
	(part, waveform) => waveforms.get(part)?.(waveform)
)

/** Draws only what is on screen, so the page opens fast with every drum listed. */
const visible = new Set<string>()
const watcher = new IntersectionObserver(
	(entries) => {
		for (const { target, isIntersecting } of entries) {
			const { part } = (target as HTMLElement).dataset
			if (isIntersecting) {
				visible.add(part!)
				previews.request(part!)
			} else {
				visible.delete(part!)
			}
		}
	},
	{ rootMargin: "200px" }
)
kit.onChange(() => {
	for (const part of visible) {
		previews.request(part)
	}
})

const createCard = ({ part, name, note }: DrumPadDefinition) => {
	const waveform = createWaveform("voice-wave")
	waveforms.set(part, waveform.set)
	const edit = make("a", "ds-button", "Edit")
	edit.href = `./index.html#voice=${part}`
	edit.setAttribute("aria-label", `Edit ${name} in the Drum Studio`)
	const card = make(
		"article",
		"voice-card ds-card",
		make("div", "voice-head", make("h2", "", name), make("span", "", `MIDI ${note}`)),
		waveform.element,
		make(
			"div",
			"voice-actions",
			...STRIKES.map(([label, velocity]) => {
				const button = createButton(label, () => void kit.play(part, velocity), signal)
				button.setAttribute("aria-label", `${label} ${name}`)
				return button
			}),
			edit
		)
	)
	card.dataset.part = part
	card.dataset.hue = ""
	card.style.setProperty("--ds-hue", String(getVoiceHue(part)))
	watcher.observe(card)
	return card
}
const cards = EXTENDED_DRUM_PADS.map((pad) => ({ pad, card: createCard(pad) }))

const groups = createSegmented(
	"Drum group",
	[
		{ name: "All", value: ALL },
		...DRUM_PAD_GROUPS.map(({ id, label }) => ({ name: label, value: id }))
	],
	ALL,
	(group) => {
		for (const { pad, card } of cards) {
			card.hidden = group !== ALL && pad.group !== group
		}
	}
)
const kitSelect = createKitPicker(kit.options.kitPreset, (value) => {
	if (value !== kit.options.kitPreset) {
		kit.configure({ kitPreset: value })
	}
})
const voicingSelect = createSelect(
	"Kit voicing",
	KIT_TUNING_PRESETS.map(({ id, title }) => ({ name: title, value: id })),
	kit.synth.getTuningSettings().voicing,
	(value) => {
		if (isKitTuningPresetId(value)) {
			kit.synth.setTuningSettings({ voicing: value })
			kit.configure({})
		}
	}
)
const temperamentSelect = createSelect(
	"Temperament",
	TUNING_TEMPERAMENTS.map(({ id, title }) => ({ name: title, value: id })),
	kit.synth.getTuningSettings().temperament,
	(value) => {
		if (isTuningTemperamentId(value)) {
			kit.synth.setTuningSettings({ temperament: value })
			kit.configure({})
		}
	}
)
const tuning = createSlider({
	label: "Tuning",
	value: 0,
	min: -24,
	max: 24,
	step: 0.5,
	unit: "st",
	onInput: (value) => kit.configure({ tuning: value }),
	onReset() {
		kit.configure({ tuning: 0 })
		tuning.set(0)
	}
})
const decay = createSlider({
	label: "Decay",
	value: 100,
	min: 20,
	max: 250,
	step: 5,
	unit: "%",
	onInput: (value) => kit.configure({ decay: value / 100 }),
	onReset() {
		kit.configure({ decay: 1 })
		decay.set(100)
	}
})
const controls = make(
	"section",
	"groove ds-card",
	make(
		"div",
		"lab-controls",
		kitSelect.element,
		voicingSelect.element,
		temperamentSelect.element,
		tuning.element,
		decay.element
	),
	make(
		"div",
		"ds-row",
		groups.element,
		createButton("Stop all sound", () => kit.synth.allNotesOff(), signal)
	)
)
controls.setAttribute("aria-label", "Kit")

document
	.getElementById("lab")!
	.append(
		make(
			"div",
			"drum-studio",
			controls,
			make("div", "voice-grid", ...cards.map(({ card }) => card))
		)
	)