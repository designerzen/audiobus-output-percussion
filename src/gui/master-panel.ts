import { DRUM_COMPRESSOR_PARAMETERS, type DrumCompressorSettings } from "../drum-compressor.ts"
import type { DrumKitGuiOptions, DrumPanel, DrumStudio } from "./drum-kit-gui.ts"
import { createSlider, createSwitch, make } from "./gadgets.ts"

const SVG = "http://www.w3.org/2000/svg"
const FLOOR_DB = -60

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
	key: "channel" | "tuning" | "decay" | "snareReverb"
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
		key: "tuning",
		label: "Kit tuning",
		min: -24,
		max: 24,
		step: 1,
		initial: 0,
		unit: "st",
		description: "Moves every drum together, in semitones."
	},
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
		key: "snareReverb",
		label: "Snare room",
		min: 0,
		max: 1,
		step: 0.01,
		initial: 0.2,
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

/** Settings for the whole kit, then the compressor the kit is mixed through. */
export function createMasterPanel(studio: DrumStudio): MasterPanel {
	const { host } = studio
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

	const reduction = make("p", "ds-reduction", describeReduction(0))
	if (synth) {
		const curve = createCurve()
		const controls = make("div", "ds-params")
		const draw = () => curve.draw(synth.getCompressor())
		const enabled = createSwitch(
			"Compress the kit",
			synth.getCompressor().compressorEnabled,
			(compressorEnabled) => {
				studio.setCompressor({ compressorEnabled })
				draw()
				studio.commit()
			}
		)
		refreshers.push(() => enabled.set(synth.getCompressor().compressorEnabled), draw)
		for (const [name, spec] of Object.entries(DRUM_COMPRESSOR_PARAMETERS)) {
			const key = name as keyof typeof DRUM_COMPRESSOR_PARAMETERS
			const read = () => synth.getCompressor()[key] * spec.scale
			const apply = (value: number) => {
				studio.setCompressor({ [key]: value / spec.scale })
				draw()
			}
			const slider = createSlider({
				label: spec.name,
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
			refreshers.push(() => slider.set(read()))
			controls.append(slider.element)
		}
		draw()
		const section = make(
			"section",
			"ds-group",
			make("h4", "", "Kit compressor"),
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