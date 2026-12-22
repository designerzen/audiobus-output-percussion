import { describe, expect, it, vi } from "vitest"
import {
	DRUM_KIT_PRESETS,
	EXTENDED_DRUM_PADS,
	GENERAL_MIDI_PERCUSSION_NOTES,
	getVoiceParameters,
	PercussionSynth
} from "../index.ts"
import { createMockContext } from "./mock-context.ts"

describe("audiobus-output-percussion", () => {
	it("supports real-time per-voice customization, mute/solo, and preset snapshot round-trip", () => {
		const { context, sources } = createMockContext()
		const synth = new PercussionSynth(context)

		synth.setVoiceCustomization("kick", { sineEnd: 55, tuning: 12, level: 1.2, decay: 1.5 })
		synth.trigger({ part: "kick", velocity: 0.8, triggerAt: 6 })
		expect(sources[0].frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(
			110,
			expect.any(Number)
		)

		// Mute suppresses hits; solo suppresses non-solo voices.
		const countBeforeMute = sources.length
		synth.setVoiceCustomization("kick", { mute: true })
		synth.trigger({ part: "kick", velocity: 1, triggerAt: 6.1 })
		expect(sources.length).toBe(countBeforeMute)

		synth.setVoiceCustomization("kick", { mute: false })
		synth.setVoiceCustomization("snare", { solo: true })
		synth.trigger({ part: "kick", velocity: 1, triggerAt: 6.2 })
		expect(sources.length).toBe(countBeforeMute)
		synth.trigger({ part: "snare", velocity: 1, triggerAt: 6.2 })
		expect(sources.length).toBeGreaterThan(countBeforeMute)

		// Export / import snapshot preserves kit and voice customizations.
		synth.setKitPreset("909")
		synth.setSnareReverb(0.35)
		const snapshot = synth.exportPreset()
		expect(snapshot.kitPreset).toBe("909")
		expect(snapshot.voices.kick.sineEnd).toBe(55)

		const restored = new PercussionSynth(context)
		restored.importPreset(snapshot)
		expect(restored.getKitPreset()).toBe("909")
		expect(restored.getSnareReverb()).toBe(0.35)
		expect(restored.getVoiceCustomization("kick").sineEnd).toBe(55)

		synth.destroy()
		restored.destroy()
	})

	it("gives every voice one pad and starts every parameter inside its own range", () => {
		const parts = EXTENDED_DRUM_PADS.map(({ part }) => part)
		expect(new Set(parts).size).toBe(parts.length)
		expect(parts.filter((part) => !(part in GENERAL_MIDI_PERCUSSION_NOTES))).toEqual([])
		const synth = new PercussionSynth(createMockContext().context)
		for (const { id } of DRUM_KIT_PRESETS) {
			synth.setKitPreset(id)
			for (const part of parts) {
				const defaults = synth.getVoiceDefaults(part)
				const specs = getVoiceParameters(part)
				expect(specs.length, part).toBeGreaterThan(0)
				for (const { key, min, max } of specs) {
					expect(defaults[key], `${id} ${part} ${key}`).toBeGreaterThanOrEqual(min)
					expect(defaults[key], `${id} ${part} ${key}`).toBeLessThanOrEqual(max)
				}
			}
		}
		synth.destroy()
	})

	it("reads synthesis defaults from the selected kit and forgets cleared edits", () => {
		const synth = new PercussionSynth(createMockContext().context)
		const before = synth.getVoiceDefaults("kick")
		synth.setKitPreset("909")
		expect(synth.getVoiceDefaults("kick")).not.toEqual(before)
		synth.setVoiceCustomization("hatClosed", { pan: -0.5 })
		expect(synth.getVoicePan("hatClosed")).toBe(-0.5)
		synth.setVoiceCustomization("hatClosed", { pan: undefined })
		expect(synth.getAllVoiceCustomizations()).toEqual({})
		synth.destroy()
	})

	it("ignores unknown ids and bounds numbers in a damaged kit file", () => {
		const synth = new PercussionSynth(createMockContext().context)
		const file = {
			kitPreset: "nope",
			voices: { kick: { level: 99, tuning: "high", bogus: 1 }, snare: null },
			compressor: { compressorRatio: Number.NaN, compressorThreshold: -900 }
		}
		synth.importPreset(file as never)
		expect(synth.getKitPreset()).toBe("default")
		expect(synth.getAllVoiceCustomizations()).toEqual({ kick: { level: 2 } })
		expect(synth.getCompressor().compressorRatio).toBeGreaterThanOrEqual(1)
		expect(synth.getCompressor().compressorThreshold).toBeGreaterThanOrEqual(-100)
		synth.destroy()
	})

	it("reports accepted hits only, until the listener is removed", () => {
		const synth = new PercussionSynth(createMockContext().context)
		const heard = vi.fn()
		const stop = synth.onHit(heard)
		synth.setVoiceCustomization("kick", { mute: true })
		synth.trigger({ part: "kick", velocity: 1, triggerAt: 6 })
		expect(heard).not.toHaveBeenCalled()
		synth.trigger({ part: "snare", velocity: 0.5, triggerAt: 6 })
		expect(heard).toHaveBeenCalledWith("snare", 0.5, 6)
		stop()
		synth.trigger({ part: "snare", velocity: 0.5, triggerAt: 7 })
		expect(heard).toHaveBeenCalledOnce()
		synth.destroy()
	})
})