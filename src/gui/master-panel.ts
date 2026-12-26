import {
	COMPRESSOR_PRESETS,
	DEFAULT_MASTER_TONE,
	DEFAULT_PERCUSSION_ROOM,
	MASTER_TONE_PRESETS,
	ROOM_PRESETS
} from "../bus-presets.ts"
import { DRUM_COMPRESSOR_PARAMETERS, type DrumCompressorSettings } from "../drum-compressor.ts"
import type { DrumKitGuiOptions, DrumPanel, DrumStudio } from "./drum-kit-gui.ts"
import { createButton, createSelect, createSlider, createSwitch, make } from "./gadgets.ts"

const SVG = "http://www.w3.org/2000/svg"
const FLOOR_DB = -60

const custom = { name: "Custom", value: "custom", disabled: true }
const matches = <T extends object>(current: T, preset: T) =>
	(Object.keys(preset) as (keyof T)[]).every((key) => current[key] === preset[key])

const describeReduction = (reduction: number) =>
	`Gain reduction ${Math.abs(reduction).toFixed(1)} dB`

/** Compressor output level for an input level, both in dB, including make-up gain. */
export function compressedLevel(input: number, settings: Readonly<DrumCompressorSettings>): number {
	const {
		compressorThreshold: threshold,
		compressorRatio: ratio,
		compressorKnee: knee,
		compressorMakeupGain: makeup
	} = settings
	const over = input - threshold
	if (over <= 0) {
		return input + makeup
	}
	// The knee starts at the threshold and eases into the full ratio above it.
	const bend = Math.min(over, knee)
	const eased = knee > 0 ? bend + ((1 / ratio - 1) * bend * bend) / (2 * knee) : 0
	return threshold + eased + (over - bend) / ratio + makeup
}

function createCurve() {
	const element = document.createElementNS(SVG, "svg")
	element.setAttribute("class", "ds-curve")
	element.setAttribute("viewBox", "0 0 60 60")
	element.setAttribute("role", "img")
	element.setAttribute("aria-label", "Compressor curve: input level against output level")
	const unity = document.createElementNS(SVG, "line")
	for (const [name, value] of [
		["x1", 0],
		["y1", 60],
		["x2", 60],
		["y2", 0]
	] as const) {
		unity.setAttribute(name, String(value))
	}
	const path = document.createElementNS(SVG, "path")
	element.append(unity, path)
	return {
		element,
		draw(settings: Readonly<DrumCompressorSettings>) {
			const points: string[] = []
			for (let input = FLOOR_DB; input <= 0; input++) {
				const level = settings.compressorEnabled ? compressedLevel(input, settings) : input
				points.push(`${input - FLOOR_DB} ${(-level).toFixed(2)}`)
			}
			path.setAttribute("d", `M${points.join("L")}`)
		}
	}
}

export interface MasterPanel extends DrumPanel {
	/** Shows how hard the compressor is working, in dB. */
	meter(reduction: number): void
}

interface KitSlider {
	key: "channel" | "decay"
	label: string
	min: number
	max: number
	step: number
	initial: number
	scale?: number
	unit?: string
	description?: string
}

const KIT_SLIDERS: readonly KitSlider[] = [
	{
		key: "decay",
		label: "Kit decay",
		min: 0.1,
		max: 4,
		step: 0.1,
		initial: 1,
		scale: 100,
		unit: "%"
	},
	{
		key: "channel",
		label: "MIDI channel",
		min: 0,
		max: 16,
		step: 1,
		initial: 0,
		description: "0 listens to every channel."
	}
]

/** Settings for the whole kit, room ambience, master tone/character, and the bus compressor. */
export function createMasterPanel(studio: DrumStudio): MasterPanel {
	const { host, signal } = studio
	const { synth } = host
	const refreshers: Array<() => void> = []
	const kit = make("div", "ds-params")
	const element = make("div", "ds-master", kit)

	for (const spec of KIT_SLIDERS) {
		const { key, label, min, max, step, initial, scale = 1, unit, description } = spec
		if (host.getOptions()[key] === undefined) {
			continue
		}
		const read = () => (host.getOptions()[key] ?? initial) * scale
		const apply = (value: number) =>
			studio.configure({ [key]: value / scale } as Partial<DrumKitGuiOptions>)
		const slider = createSlider({
			label,
			name: key,
			unit,
			description,
			value: read(),
			min: min * scale,
			max: max * scale,
			step: step * scale,
			onInput: apply,
			onCommit: studio.commit,
			onReset() {
				apply(initial * scale)
				slider.set(read())
				studio.commit()
			}
		})
		refreshers.push(() => slider.set(read()))
		kit.append(slider.element)
	}

	const snareReverbSlider = createSlider({
		label: "Snare room",
		name: "snareReverb",
		unit: "%",
		value: host.getOptions().snareReverb * 100,
		min: 0,
		max: 100,
		step: 1,
		onInput: (value) => studio.configure({ snareReverb: value / 100 }),
		onCommit: studio.commit,
		onReset() {
			studio.configure({ snareReverb: 0.2 })
			snareReverbSlider.set(20)
			studio.commit()
		}
	})
	refreshers.push(() => snareReverbSlider.set(host.getOptions().snareReverb * 100))

	if (!synth) {
		kit.append(snareReverbSlider.element)
	}

	const reduction = make("p", "ds-reduction", describeReduction(0))
	if (synth) {
		const stereo = createSwitch("Stereo panning", synth.getStereoEnabled(), (enabled) => {
			synth.setStereoEnabled(enabled)
			studio.commit()
		})
		kit.append(stereo.element)
		refreshers.push(() => stereo.set(synth.getStereoEnabled()))
		// 1. Stereo Room Ambience section
		const roomControls = make("div", "ds-params", snareReverbSlider.element)
		const roomPresetSelect = createSelect(
			"Room preset",
			[custom, ...ROOM_PRESETS.map(({ id, title }) => ({ name: title, value: id }))],
			"custom",
			(value) => {
				const preset = ROOM_PRESETS.find((r) => r.id === value)
				if (!preset) {
					return
				}
				studio.configure({ snareReverb: preset.snareReverb })
				studio.setRoom(preset.room)
				studio.commit()
			}
		)
		refreshers.push(() => {
			const room = synth.getRoom()
			const preset = ROOM_PRESETS.find(
				(p) => p.snareReverb === host.getOptions().snareReverb && matches(room, p.room)
			)
			roomPresetSelect.set(preset?.id ?? "custom")
		})
		const roomSliders = [
			{
				label: "Kit room send",
				unit: "%",
				min: 0,
				max: 100,
				step: 1,
				scale: 100,
				initial: DEFAULT_PERCUSSION_ROOM.kitSend,
				key: "kitSend" as const,
				description: "Blends all drums into the stereo room."
			},
			{
				label: "Room size",
				unit: "s",
				min: 0.15,
				max: 3.5,
				step: 0.05,
				scale: 1,
				initial: DEFAULT_PERCUSSION_ROOM.size,
				key: "size" as const,
				description: "Reverb decay time (RT60)."
			},
			{
				label: "Room tone",
				min: -100,
				max: 100,
				step: 1,
				scale: 100,
				initial: DEFAULT_PERCUSSION_ROOM.tone,
				key: "tone" as const,
				description: "Below zero is warm and dark; above zero is bright."
			},
			{
				label: "Pre-delay",
				unit: "ms",
				min: 0,
				max: 80,
				step: 1,
				scale: 1000,
				initial: DEFAULT_PERCUSSION_ROOM.preDelay,
				key: "preDelay" as const
			}
		]
		for (const spec of roomSliders) {
			const read = () => synth.getRoom()[spec.key] * spec.scale
			const slider = createSlider({
				label: spec.label,
				name: spec.key,
				unit: spec.unit,
				description: spec.description,
				value: read(),
				min: spec.min,
				max: spec.max,
				step: spec.step,
				onInput: (value) => studio.setRoom({ [spec.key]: value / spec.scale }),
				onCommit: studio.commit,
				onReset() {
					studio.setRoom({ [spec.key]: spec.initial })
					slider.set(spec.initial * spec.scale)
					studio.commit()
				}
			})
			refreshers.push(() => slider.set(read()))
			roomControls.append(slider.element)
		}
		const roomSection = make(
			"section",
			"ds-group",
			make(
				"div",
				"ds-group-head",
				make("h4", "", "Stereo room ambience"),
				createButton(
					"Reset room",
					() => {
						studio.configure({ snareReverb: 0.2 })
						studio.setRoom({ ...DEFAULT_PERCUSSION_ROOM })
						studio.commit()
					},
					signal,
					"quiet"
				)
			),
			make("div", "ds-preset-row", roomPresetSelect.element),
			roomControls
		)
		roomSection.setAttribute("aria-label", "Stereo room ambience")
		element.append(roomSection)

		// 2. Master Tone & Bus Character section
		const toneControls = make("div", "ds-params")
		const tonePresetSelect = createSelect(
			"Bus character preset",
			[custom, ...MASTER_TONE_PRESETS.map(({ id, title }) => ({ name: title, value: id }))],
			"custom",
			(value) => {
				const preset = MASTER_TONE_PRESETS.find((p) => p.id === value)
				if (!preset) {
					return
				}
				studio.setMasterTone(preset.tone)
				studio.commit()
			}
		)
		refreshers.push(() => {
			const tone = synth.getMasterTone()
			tonePresetSelect.set(
				MASTER_TONE_PRESETS.find((p) => matches(tone, p.tone))?.id ?? "custom"
			)
		})
		const toneSliders = [
			{
				label: "Low punch",
				unit: "dB",
				min: -12,
				max: 12,
				step: 0.5,
				scale: 1,
				initial: DEFAULT_MASTER_TONE.lowGain,
				key: "lowGain" as const,
				description: "Low-shelf EQ at 90 Hz."
			},
			{
				label: "Mid presence",
				unit: "dB",
				min: -12,
				max: 12,
				step: 0.5,
				scale: 1,
				initial: DEFAULT_MASTER_TONE.midGain,
				key: "midGain" as const,
				description: "Peaking EQ at 1.2 kHz (cut to scoop, boost for attack)."
			},
			{
				label: "High air",
				unit: "dB",
				min: -12,
				max: 12,
				step: 0.5,
				scale: 1,
				initial: DEFAULT_MASTER_TONE.highGain,
				key: "highGain" as const,
				description: "High-shelf EQ at 8 kHz."
			},
			{
				label: "Bus drive",
				unit: "%",
				min: 0,
				max: 100,
				step: 1,
				scale: 100,
				initial: DEFAULT_MASTER_TONE.busDrive,
				key: "busDrive" as const,
				description: "Warm analog tape & preamp saturation across the kit."
			},
			{
				label: "Bit depth",
				unit: "bit",
				min: 4,
				max: 16,
				step: 1,
				scale: 1,
				initial: DEFAULT_MASTER_TONE.bitDepth,
				key: "bitDepth" as const,
				description: "16 is clean; lower values add vintage sampler grit."
			},
			{
				label: "Bandwidth",
				unit: "Hz",
				min: 2000,
				max: 20000,
				step: 200,
				scale: 1,
				initial: DEFAULT_MASTER_TONE.bandwidth,
				key: "bandwidth" as const,
				description: "Output low-pass filter; 20000 Hz is wide open."
			}
		]
		for (const spec of toneSliders) {
			const read = () => synth.getMasterTone()[spec.key] * spec.scale
			const slider = createSlider({
				label: spec.label,
				name: spec.key,
				unit: spec.unit,
				description: spec.description,
				value: read(),
				min: spec.min,
				max: spec.max,
				step: spec.step,
				onInput: (value) => studio.setMasterTone({ [spec.key]: value / spec.scale }),
				onCommit: studio.commit,
				onReset() {
					studio.setMasterTone({ [spec.key]: spec.initial })
					slider.set(spec.initial * spec.scale)
					studio.commit()
				}
			})
			refreshers.push(() => slider.set(read()))
			toneControls.append(slider.element)
		}
		const toneSection = make(
			"section",
			"ds-group",
			make(
				"div",
				"ds-group-head",
				make("h4", "", "Master tone & character"),
				createButton(
					"Reset tone",
					() => {
						studio.setMasterTone({ ...DEFAULT_MASTER_TONE })
						studio.commit()
					},
					signal,
					"quiet"
				)
			),
			make("div", "ds-preset-row", tonePresetSelect.element),
			toneControls
		)
		toneSection.setAttribute("aria-label", "Master tone and character")
		element.append(toneSection)

		// 3. Kit Compressor section
		const curve = createCurve()
		const controls = make("div", "ds-params")
		const draw = () => curve.draw(synth.getCompressor())
		const compPresetSelect = createSelect(
			"Compressor preset",
			[custom, ...COMPRESSOR_PRESETS.map(({ id, title }) => ({ name: title, value: id }))],
			"custom",
			(value) => {
				const preset = COMPRESSOR_PRESETS.find((p) => p.id === value)
				if (!preset) {
					return
				}
				studio.setCompressor(preset.settings)
				draw()
				studio.commit()
			}
		)
		const enabled = createSwitch(
			"Compress the kit",
			synth.getCompressor().compressorEnabled,
			(compressorEnabled) => {
				studio.setCompressor({ compressorEnabled })
				draw()
				studio.commit()
			}
		)
		enabled.element.querySelector("ui-switch")!.setAttribute("name", "compressorEnabled")
		refreshers.push(() => {
			const compressor = synth.getCompressor()
			enabled.set(compressor.compressorEnabled)
			compPresetSelect.set(
				COMPRESSOR_PRESETS.find((p) => matches(compressor, p.settings))?.id ?? "custom"
			)
		}, draw)
		for (const [name, spec] of Object.entries(DRUM_COMPRESSOR_PARAMETERS)) {
			const key = name as keyof typeof DRUM_COMPRESSOR_PARAMETERS
			const read = () => synth.getCompressor()[key] * spec.scale
			const apply = (value: number) => {
				studio.setCompressor({ [key]: value / spec.scale })
				draw()
			}
			const slider = createSlider({
				label: spec.name,
				name,
				unit: spec.unit,
				value: read(),
				min: spec.min * spec.scale,
				max: spec.max * spec.scale,
				step: spec.step * spec.scale,
				onInput: apply,
				onCommit: studio.commit,
				onReset() {
					apply(spec.initial * spec.scale)
					slider.set(read())
					studio.commit()
				}
			})
			refreshers.push(() => {
				slider.set(read())
				slider.element.toggleAttribute("disabled", !synth.getCompressor().compressorEnabled)
			})
			controls.append(slider.element)
		}
		draw()
		const section = make(
			"section",
			"ds-group",
			make("h4", "", "Kit compressor"),
			make("div", "ds-preset-row", compPresetSelect.element),
			make(
				"div",
				"ds-comp",
				make("div", "ds-comp-view", enabled.element, curve.element, reduction),
				controls
			)
		)
		section.setAttribute("aria-label", "Kit compressor")
		element.append(section)
	}

	return {
		element,
		sync() {
			for (const refresh of refreshers) {
				refresh()
			}
		},
		meter(amount) {
			const text = describeReduction(amount)
			if (reduction.textContent !== text) {
				reduction.textContent = text
			}
		}
	}
}