// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import {
	compressedLevel,
	createDrumKitGui,
	createKitPicker,
	DEFAULT_DRUM_COMPRESSOR_SETTINGS,
	getDrumKitPreset,
	PercussionSynth,
	type DrumKitGuiOptions
} from "../index.ts"
import { createMockContext } from "./mock-context.ts"

const cleanups: Array<() => void> = []
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) {
		cleanup()
	}
	document.body.replaceChildren()
})

function setup({ withSynth = true } = {}) {
	const synth = withSynth ? new PercussionSynth(createMockContext().context) : undefined
	const options: DrumKitGuiOptions = {
		volume: 0.6,
		channel: 0,
		tuning: 0,
		decay: 1,
		snareReverb: 0.2,
		panningPreset: "modern",
		kitPreset: "default"
	}
	const triggerPart = vi.fn()
	const voicesChanged = vi.fn()
	const gui = createDrumKitGui({
		synth,
		getOptions: () => ({ ...options }),
		configure(patch) {
			Object.assign(options, patch)
			synth?.setKitPreset(options.kitPreset)
		},
		triggerPart,
		voicesChanged
	})
	document.body.append(gui.element)
	cleanups.push(() => {
		gui.dispose()
		synth?.destroy()
	})
	const find = <T extends HTMLElement>(selector: string) => {
		const element = gui.element.querySelector<T>(selector)
		if (!element) {
			throw new Error(`Nothing matches ${selector}`)
		}
		return element
	}
	const button = (text: string) => {
		const match = [...gui.element.querySelectorAll("button")].find(
			({ textContent }) => textContent === text
		)
		if (!match) {
			throw new Error(`No ${text} button`)
		}
		return match
	}
	const pad = (part: string) => find<HTMLButtonElement>(`.ds-pad[data-part="${part}"]`)
	/** The gadgets are not defined in happy-dom, so send the events the real ones send. */
	const press = (name: string, value: boolean) =>
		find(`[aria-label="${name}"]`)
			.closest("ui-toggle")!
			.dispatchEvent(new CustomEvent("pressedchange", { detail: { value } }))
	const slide = (selector: string, value: number, type: "input" | "change") => {
		const slider = Object.assign(find(selector), { value })
		slider.dispatchEvent(new Event(type, { bubbles: true }))
	}
	return {
		synth: synth!,
		options,
		gui,
		find,
		button,
		pad,
		press,
		slide,
		triggerPart,
		voicesChanged
	}
}

describe("Drum Studio", () => {
	it("plays and selects from the pads, then cleans up", () => {
		const { gui, pad, find, triggerPart } = setup()
		expect(gui.element.querySelectorAll(".ds-pad")).toHaveLength(12)
		pad("snare").click()
		expect(triggerPart).toHaveBeenCalledWith("snare", 38, 100)
		expect(find(".ds-sound-name").textContent).toBe("Snare")
		expect(pad("snare").getAttribute("aria-current")).toBe("true")
		gui.selectPart("metalHit")
		expect(pad("metalHit").dataset.selected).toBe("true")
		gui.dispose()
		expect(gui.element.isConnected).toBe(false)
	})

	it("mutes and solos the synth from the gadgets' own events", () => {
		const { synth, pad, press } = setup()
		press("Mute Kick", true)
		expect(synth.getVoiceCustomization("kick")).toEqual({ mute: true })
		expect(pad("kick").dataset.muted).toBe("true")
		press("Mute Kick", false)
		expect(synth.getAllVoiceCustomizations()).toEqual({})
		press("Solo Kick", true)
		expect(pad("snare").dataset.silent).toBe("true")
		expect(pad("kick").dataset.silent).toBe("false")
	})

	it("puts snare crunch first and keeps the displayed voicing in sync with edits and undo", () => {
		const { pad, find, slide, button, synth } = setup()
		pad("snare").click()
		const preset = find(".ds-sound ui-select")
		preset.dispatchEvent(new CustomEvent("valuechange", { detail: { value: "crunchy-cut" } }))
		expect(synth.getVoiceCustomization("snare").drive).toBe(6.5)
		expect(find(".ds-sound .ds-group").getAttribute("aria-label")).toBe("Crunch & snap")
		expect(preset.getAttribute("default-value")).toBe("crunchy-cut")
		slide('.ds-sound ag-slider[name="voice-bite"]', 43, "change")
		expect(preset.getAttribute("default-value")).toBe("custom")
		button("Undo").click()
		expect(preset.getAttribute("default-value")).toBe("crunchy-cut")
		expect(synth.getVoiceCustomization("snare").bite).toBe(0.78)
	})

	it("mixes pan, room and drive without changing level and restores stereo with undo", () => {
		const { find, slide, button, synth, press } = setup()
		for (const key of ["pan", "roomSend", "saturation"]) {
			find(".ds-mixer ui-segmented-control").dispatchEvent(
				new CustomEvent("valuechange", { detail: { value: key } })
			)
			slide(`.ds-mixer ag-slider[name="kick-${key}"]`, 60, "change")
		}
		expect(synth.getVoiceCustomization("kick")).toEqual({
			pan: 0.6,
			roomSend: 0.6,
			saturation: 0.6
		})
		press("Solo Kick", true)
		button("Clear solos").click()
		expect(synth.getVoiceCustomization("kick").solo).toBeUndefined()
		find(".ds-master ui-switch").dispatchEvent(
			new CustomEvent("checkedchange", { detail: { value: false } })
		)
		expect(synth.getStereoEnabled()).toBe(false)
		button("Undo").click()
		expect(synth.getStereoEnabled()).toBe(true)
		press("Show drum pads", false)
		expect(find(".ds-pads").hidden).toBe(true)
	})

	it("changes the sound while a slider moves and saves once it settles", () => {
		const { synth, slide, voicesChanged, find } = setup()
		slide('.ds-sound ag-slider[label="Tune"]', 3, "input")
		slide('.ds-sound ag-slider[label="Tune"]', 5, "input")
		expect(synth.getVoiceCustomization("kick").tuning).toBe(5)
		expect(find('.ds-sound ag-slider[label="Tune"]').hasAttribute("data-edited")).toBe(true)
		expect(voicesChanged).not.toHaveBeenCalled()
		slide('.ds-sound ag-slider[label="Tune"]', 5, "change")
		expect(voicesChanged).toHaveBeenCalledOnce()
	})

	it("fills sliders that cross zero outwards from zero", () => {
		const { slide, button, find } = setup()
		const pan = find('.ds-sound ag-slider[name="voice-pan"]')
		const filled = () => ["start", "size"].map((edge) => pan.style.getPropertyValue(`--ds-fill-${edge}`))
		expect(pan.style.getPropertyValue("--ds-zero")).toBe("50%")
		expect(filled()).toEqual(["50%", "0%"])
		slide('.ds-sound ag-slider[name="voice-pan"]', -40, "change")
		expect(filled()).toEqual(["30%", "20%"])
		button("Undo").click()
		expect(filled()).toEqual(["50%", "0%"])
		expect(find('.ds-sound ag-slider[name="voice-level"]').hasAttribute("data-bipolar")).toBe(false)
	})

	it("undoes and redoes drum edits and kit settings without losing focus", () => {
		const { synth, options, slide, button, press, find } = setup()
		press("Mute Kick", true)
		slide('[name="tuning"]', 7, "change")
		button("Undo").focus()
		button("Undo").click()
		expect(options.tuning).toBe(0)
		expect(synth.getVoiceCustomization("kick").mute).toBe(true)
		button("Undo").click()
		expect(synth.getAllVoiceCustomizations()).toEqual({})
		expect(button("Undo").getAttribute("aria-disabled")).toBe("true")
		expect(document.activeElement).toBe(button("Undo"))
		for (const _ of [1, 2]) {
			find(".ds-pad").dispatchEvent(
				new KeyboardEvent("keydown", { key: "y", ctrlKey: true, bubbles: true })
			)
		}
		expect(options.tuning).toBe(7)
		expect(synth.getVoiceCustomization("kick").mute).toBe(true)
	})

	it("resets every drum in one undoable step", () => {
		const { synth, button, press } = setup()
		press("Mute Kick", true)
		press("Solo Snare", true)
		button("Reset all sounds").click()
		expect(synth.getAllVoiceCustomizations()).toEqual({})
		button("Undo").click()
		expect(synth.getAllVoiceCustomizations()).toEqual({
			kick: { mute: true },
			snare: { solo: true }
		})
	})

	it("loads a kit file and explains one it cannot read", async () => {
		const { synth, options, find } = setup()
		const load = async (text: string) => {
			const file = new File([text], "mine.json")
			find("ui-file-input").dispatchEvent(
				new CustomEvent("valuechange", { detail: { value: [file] } })
			)
			await vi.waitFor(() => expect(find(".ds-status").textContent).toContain("mine.json"))
		}
		await load(
			JSON.stringify({ kitPreset: "909", tuning: 4, voices: { kick: { level: 0.5 } } })
		)
		expect(options).toMatchObject({ kitPreset: "909", tuning: 4 })
		expect(synth.getVoiceCustomization("kick")).toEqual({ level: 0.5 })
		find(".ds-status").textContent = ""
		await load("not json")
		expect(find(".ds-status").textContent).toContain("is not a drum kit")
		expect(synth.getVoiceCustomization("kick")).toEqual({ level: 0.5 })
	})

	it("keeps the pads and kit settings when another device makes the sound", () => {
		const { gui, pad, slide, options, triggerPart } = setup({ withSynth: false })
		pad("clap").click()
		expect(triggerPart).toHaveBeenCalledWith("clap", 39, 100)
		expect(pad("clap").dataset.active).toBe("true")
		slide('[name="tuning"]', 2, "change")
		expect(options.tuning).toBe(2)
		expect(gui.element.querySelector(".ds-mixer")).toBeNull()
	})

	it("reports a kit that fails to play", () => {
		const { pad, find, triggerPart } = setup()
		triggerPart.mockImplementation(() => {
			throw new Error("Audio is unavailable")
		})
		pad("kick").click()
		expect(find(".ds-status").textContent).toBe("Audio is unavailable")
	})

	it("exposes Tuning tab controls, voice voicings, room ambience and master tone with undo", () => {
		const { synth, find, button, slide, triggerPart } = setup()

		// Tuning tab controls update synth tuning settings and are undoable.
		const voicingControl = find('.ds-tuning ui-select[default-value="natural"]')
		voicingControl.dispatchEvent(
			new CustomEvent("valuechange", { detail: { value: "jazz-bebop" } })
		)
		expect(synth.getTuningSettings().voicing).toBe("jazz-bebop")

		const tempControl = find('.ds-tuning ui-select[default-value="equal"]')
		tempControl.dispatchEvent(new CustomEvent("valuechange", { detail: { value: "just" } }))
		expect(synth.getTuningSettings().temperament).toBe("just")

		button("432 Hz").click()
		expect(synth.getTuningSettings().referencePitch).toBe(432)
		expect(find(".ds-tuning-readout").textContent).toContain("Hz")

		slide('.ds-tuning ag-slider[name="detune"]', 25, "change")
		expect(synth.getTuningSettings().detune).toBe(25)

		// Voice voicing picker in Sound panel applies a curated voicing and auditions it.
		const voiceSelect = find('.ds-sound ui-select[default-value="kit-default"]')
		voiceSelect.dispatchEvent(
			new CustomEvent("valuechange", { detail: { value: "punchy-909" } })
		)
		expect(synth.getVoiceCustomization("kick").clickLevel).toBeGreaterThan(0)
		expect(triggerPart).toHaveBeenCalled()

		// Master tone preset applies bus EQ/character and Undo restores previous state.
		const busSelect = find('.ds-master ui-select[default-value="clean"]')
		busSelect.dispatchEvent(new CustomEvent("valuechange", { detail: { value: "warm-tape" } }))
		expect(synth.getMasterTone().busDrive).toBeGreaterThan(0)
		button("Undo").click()
		expect(synth.getMasterTone().busDrive).toBe(0)
	})
})

describe("compressor curve", () => {
	it("leaves quiet levels alone, applies the ratio above the knee and never jumps", () => {
		const settings = {
			...DEFAULT_DRUM_COMPRESSOR_SETTINGS,
			compressorThreshold: -30,
			compressorRatio: 4,
			compressorKnee: 10,
			compressorMakeupGain: 0
		}
		expect(compressedLevel(-40, settings)).toBe(-40)
		expect(compressedLevel(-8, settings) - compressedLevel(-12, settings)).toBeCloseTo(1)
		for (const edge of [-30, -20]) {
			expect(compressedLevel(edge + 1e-6, settings)).toBeCloseTo(
				compressedLevel(edge, settings),
				4
			)
		}
	})
})
describe("kit picker", () => {
	it("files kits under their maker, steps through them and describes each one", () => {
		const chosen: string[] = []
		const picker = createKitPicker("808", (id) => chosen.push(id))
		const about = () => picker.element.querySelector(".kit-about")?.textContent
		const item = picker.element.querySelector('ui-combobox-item[value="808"]')
		expect(item?.getAttribute("keywords")).toContain("Roland")
		expect(about()).toBe(getDrumKitPreset("808").description)
		picker.element.querySelector<HTMLButtonElement>('[aria-label="Next kit"]')!.click()
		picker.element.querySelector<HTMLButtonElement>('[aria-label="Previous kit"]')!.click()
		expect(chosen).toEqual(["909", "808"])
		picker.set("nes")
		expect(about()).toBe(getDrumKitPreset("nes").description)
		expect(chosen).toHaveLength(2)
	})
})