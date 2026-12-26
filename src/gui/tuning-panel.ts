import {
	DEFAULT_PERCUSSION_TUNING,
	getKitTuningNote,
	getKitTuningPreset,
	getTuningTemperament,
	isKitTuningPresetId,
	isTuningTemperamentId,
	KIT_TUNING_PRESETS,
	NOTE_NAMES,
	REFERENCE_PITCH_STANDARDS,
	TUNING_TEMPERAMENTS,
	type PercussionTuningSettings
} from "../percussion-tuning.ts"
import type { DrumPanel, DrumStudio } from "./drum-kit-gui.ts"
import { getDrumPad } from "./drum-pads.ts"
import { createButton, createSelect, createSlider, make } from "./gadgets.ts"

const formatPitchNote = (hz: number, referencePitch: number): string => {
	const midi = Math.round(69 + 12 * Math.log2(hz / referencePitch))
	const name = NOTE_NAMES[((midi % 12) + 12) % 12]
	const octave = Math.floor(midi / 12) - 1
	return `${hz.toFixed(1)} Hz (${name}${octave})`
}

/** Musical kit tuning: voicings, root key, temperaments, concert pitch, detune and dynamics. */
export function createTuningPanel(studio: DrumStudio): DrumPanel {
	const { host, signal } = studio
	const { synth } = host
	const refreshers: Array<() => void> = []

	const readTuning = (): PercussionTuningSettings =>
		synth?.getTuningSettings() ?? { ...DEFAULT_PERCUSSION_TUNING }

	const defaultTuning =
		host.defaultTuningNote === undefined ? 0 : host.defaultTuningNote - getKitTuningNote()
	let kitTuning: HTMLElement
	if (host.defaultTuningNote === undefined) {
		const slider = createSlider({
			label: "Kit tuning",
			name: "tuning",
			unit: "st",
			description: "Moves every drum together, in semitones.",
			value: host.getOptions().tuning,
			min: -24,
			max: 24,
			step: 0.5,
			onInput: (value) => studio.configure({ tuning: value }),
			onCommit: studio.commit,
			onReset() {
				studio.configure({ tuning: 0 })
				studio.commit()
			}
		})
		kitTuning = slider.element
		refreshers.push(() => slider.set(host.getOptions().tuning))
	} else {
		const note = createSelect(
			"Tuning note",
			Array.from({ length: 128 }, (_, note) => ({
				name: NOTE_NAMES[note % 12] + (Math.floor(note / 12) - 1) + " (" + note + ")",
				value: String(note)
			})),
			String(Math.round(getKitTuningNote(host.getOptions().tuning))),
			(value) => {
				studio.configure({ tuning: Number(value) - getKitTuningNote() })
				studio.commit()
			},
			"tuningNote"
		)
		kitTuning = note.element
		refreshers.push(() =>
			note.set(String(Math.round(getKitTuningNote(host.getOptions().tuning))))
		)
	}

	const element = make("div", "ds-tuning")
	if (!synth) {
		element.append(make("div", "ds-params", kitTuning))
		return {
			element,
			sync() {
				for (const refresh of refreshers) {
					refresh()
				}
			}
		}
	}

	const initial = readTuning()
	const voicingAbout = make("p", "ds-about", getKitTuningPreset(initial.voicing).description)
	const voicingSelect = createSelect(
		"Kit voicing",
		KIT_TUNING_PRESETS.map(({ id, title }) => ({ name: title, value: id })),
		initial.voicing,
		(value) => {
			if (isKitTuningPresetId(value) && value !== readTuning().voicing) {
				studio.setTuningSettings({ voicing: value })
				voicingAbout.textContent = getKitTuningPreset(value).description
				studio.commit()
			}
		}
	)

	const rootSelect = createSelect(
		"Root key",
		[
			{ name: "Free (kit native)", value: "free" },
			...NOTE_NAMES.map((note, index) => ({ name: note, value: String(index) }))
		],
		initial.rootNote === null ? "free" : String(initial.rootNote),
		(value) => {
			const next = value === "free" ? null : Number(value)
			if (next !== readTuning().rootNote) {
				studio.setTuningSettings({ rootNote: next })
				studio.commit()
			}
		}
	)

	const temperamentAbout = make(
		"p",
		"ds-about",
		getTuningTemperament(initial.temperament).description
	)
	const temperamentSelect = createSelect(
		"Temperament",
		TUNING_TEMPERAMENTS.map(({ id, title }) => ({ name: title, value: id })),
		initial.temperament,
		(value) => {
			if (isTuningTemperamentId(value) && value !== readTuning().temperament) {
				studio.setTuningSettings({ temperament: value })
				temperamentAbout.textContent = getTuningTemperament(value).description
				studio.commit()
			}
		}
	)

	const referenceSlider = createSlider({
		label: "Reference pitch (A4)",
		name: "referencePitch",
		unit: "Hz",
		description: "Concert A4 standard (415 Baroque, 432 Verdi, 440 Concert, 442 Orchestral).",
		value: initial.referencePitch,
		min: 415,
		max: 466,
		step: 0.5,
		onInput: (value) => studio.setTuningSettings({ referencePitch: value }),
		onCommit: studio.commit,
		onReset() {
			studio.setTuningSettings({ referencePitch: 440 })
			referenceSlider.set(440)
			studio.commit()
		}
	})

	const standardButtons = REFERENCE_PITCH_STANDARDS.map(({ hz, label }) => {
		const button = createButton(
			`${hz} Hz`,
			() => {
				studio.setTuningSettings({ referencePitch: hz })
				referenceSlider.set(hz)
				studio.commit()
			},
			signal,
			"quiet ds-chip"
		)
		button.title = label
		return { hz, button }
	})

	const detuneSlider = createSlider({
		label: "Fine detune",
		name: "detune",
		unit: "ct",
		description: "Micro-tunes the whole kit in cents.",
		value: initial.detune,
		min: -100,
		max: 100,
		step: 1,
		onInput: (value) => studio.setTuningSettings({ detune: value }),
		onCommit: studio.commit,
		onReset() {
			studio.setTuningSettings({ detune: 0 })
			detuneSlider.set(0)
			studio.commit()
		}
	})

	const humanizeSlider = createSlider({
		label: "Pitch humanize",
		name: "pitchHumanize",
		unit: "ct",
		description: "Subtle per-hit organic pitch drift so repeated hits feel played by hand.",
		value: initial.pitchHumanize,
		min: 0,
		max: 50,
		step: 1,
		onInput: (value) => studio.setTuningSettings({ pitchHumanize: value }),
		onCommit: studio.commit,
		onReset() {
			studio.setTuningSettings({ pitchHumanize: 0 })
			humanizeSlider.set(0)
			studio.commit()
		}
	})

	const dynamicsSlider = createSlider({
		label: "Velocity dynamics",
		name: "dynamicsAmount",
		unit: "%",
		description:
			"How strongly velocity and strike position darken soft hits and brighten accents.",
		value: initial.dynamicsAmount * 100,
		min: 0,
		max: 100,
		step: 1,
		onInput: (value) => studio.setTuningSettings({ dynamicsAmount: value / 100 }),
		onCommit: studio.commit,
		onReset() {
			studio.setTuningSettings({ dynamicsAmount: 1 })
			dynamicsSlider.set(100)
			studio.commit()
		}
	})

	const readout = make("dl", "ds-tuning-readout")
	const updateReadout = () => {
		const current = readTuning()
		const kitSemis = host.getOptions().tuning
		const selected = studio.selected()
		const entries: Array<[string, string]> = []
		const parts = [...new Set(["kick", "snare", selected])]
		for (const part of parts) {
			const hz = synth.getEffectivePartFrequency(part, kitSemis)
			if (hz !== undefined) {
				const label = getDrumPad(part)?.name ?? part
				entries.push([label, formatPitchNote(hz, current.referencePitch)])
			}
		}
		readout.replaceChildren(
			...entries.map(([label, value]) =>
				make("div", "ds-readout-item", make("dt", "", label), make("dd", "", value))
			)
		)
	}

	const resetButton = createButton(
		"Reset tuning",
		() => {
			studio.configure({ tuning: defaultTuning })
			studio.setTuningSettings({ ...DEFAULT_PERCUSSION_TUNING })
			studio.commit()
		},
		signal,
		"quiet"
	)

	refreshers.push(() => {
		const current = readTuning()
		voicingSelect.set(current.voicing)
		voicingAbout.textContent = getKitTuningPreset(current.voicing).description
		rootSelect.set(current.rootNote === null ? "free" : String(current.rootNote))
		temperamentSelect.set(current.temperament)
		temperamentAbout.textContent = getTuningTemperament(current.temperament).description
		referenceSlider.set(current.referencePitch)
		detuneSlider.set(current.detune)
		humanizeSlider.set(current.pitchHumanize)
		dynamicsSlider.set(current.dynamicsAmount * 100)
		for (const { hz, button } of standardButtons) {
			const selected = Math.abs(current.referencePitch - hz) < 0.25
			button.toggleAttribute("data-current", selected)
			button.setAttribute("aria-pressed", String(selected))
		}
		updateReadout()
	})

	const scaleGroup = make(
		"section",
		"ds-group",
		make("div", "ds-group-head", make("h4", "", "Musical tuning & temperament"), resetButton),
		make(
			"div",
			"ds-select-grid",
			make("div", "ds-field-stack", voicingSelect.element, voicingAbout),
			make("div", "ds-field-stack", rootSelect.element),
			make("div", "ds-field-stack", temperamentSelect.element, temperamentAbout)
		),
		readout
	)
	scaleGroup.setAttribute("aria-label", "Musical tuning and temperament")

	const pitchGroup = make(
		"section",
		"ds-group",
		make("h4", "", "Pitch, detune & expression"),
		make(
			"div",
			"ds-params",
			kitTuning,
			detuneSlider.element,
			referenceSlider.element,
			humanizeSlider.element,
			dynamicsSlider.element
		),
		make(
			"div",
			"ds-pitch-chips",
			make("span", "ds-hint", "A4 standards:"),
			...standardButtons.map(({ button }) => button)
		)
	)
	pitchGroup.setAttribute("aria-label", "Pitch, detune and expression")

	element.append(scaleGroup, pitchGroup)
	updateReadout()

	return {
		element,
		sync() {
			for (const refresh of refreshers) {
				refresh()
			}
		}
	}
}