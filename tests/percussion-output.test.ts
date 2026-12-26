import { describe, expect, it, vi } from "vitest"
import {
	COMPRESSOR_PRESETS,
	DRUM_KIT_PRESETS,
	EXTENDED_DRUM_PADS,
	GENERAL_MIDI_PERCUSSION_NOTES,
	getTemperamentNoteFrequency,
	getVoiceParameters,
	getVoiceVoicings,
	KIT_TUNING_PRESETS,
	MASTER_TONE_PRESETS,
	PercussionSynth,
	resolvePartTuningRatio,
	ROOM_PRESETS,
	TUNING_TEMPERAMENTS,
	VOICE_CHANNEL_LIMITS,
	VOICE_VOICINGS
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

	it("supports temperaments, A4 concert pitch, root key locking, kit voicings and fine detune", () => {
		const { context, sources } = createMockContext()
		const synth = new PercussionSynth(context)

		// Verify all 9 temperaments produce positive finite frequencies and non-equal differs from 12-TET.
		const a4 = getTemperamentNoteFrequency(69, "equal", 440, 0)
		expect(a4).toBeCloseTo(440, 5)
		expect(getTemperamentNoteFrequency(69, "equal", 432, 0)).toBeCloseTo(432, 5)
		for (const temperament of TUNING_TEMPERAMENTS) {
			const e4 = getTemperamentNoteFrequency(64, temperament.id, 440, 0)
			expect(Number.isFinite(e4) && e4 > 0, temperament.id).toBe(true)
			if (temperament.id !== "equal") {
				const equalE4 = getTemperamentNoteFrequency(64, "equal", 440, 0)
				expect(Math.abs(e4 - equalE4), temperament.id).toBeGreaterThan(0.1)
			}
		}

		// Default tuning settings keep ratio strictly 1.
		expect(resolvePartTuningRatio("kick", 42, synth.getTuningSettings())).toBe(1)

		// Apply 432 Hz concert pitch, root key D (2), Just Intonation, Rock & Pop voicing, and +50ct detune.
		synth.setTuningSettings({
			voicing: "rock-fifths",
			rootNote: 2,
			temperament: "just",
			referencePitch: 432,
			detune: 50,
			pitchHumanize: 0,
			dynamicsAmount: 0.8
		})
		const kickHz = synth.getEffectivePartFrequency("kick")!
		const snareHz = synth.getEffectivePartFrequency("snare")!
		expect(kickHz).toBeGreaterThan(20)
		expect(snareHz).toBeGreaterThan(kickHz)

		// Fine tuning on a single drum shifts frequency precisely in cents.
		synth.setVoiceCustomization("kick", { fineTuning: 100 })
		const kickUpSemi = synth.getEffectivePartFrequency("kick")!
		expect(kickUpSemi / kickHz).toBeCloseTo(2 ** (1 / 12), 4)

		// Every kit voicing preset triggers cleanly across core drums.
		for (const preset of KIT_TUNING_PRESETS) {
			synth.setTuningSettings({ voicing: preset.id })
			const before = sources.length
			synth.trigger({ part: "kick", velocity: 0.9, triggerAt: 8 })
			synth.trigger({ part: "snare", velocity: 0.9, triggerAt: 8.1 })
			synth.trigger({ part: "tomLow", velocity: 0.9, triggerAt: 8.2 })
			expect(sources.length, preset.id).toBeGreaterThan(before)
		}
		synth.destroy()
	})

	it("wires kick beater click & drive, hat metal spread, tom stick, room bus and master tone", () => {
		const { context, sources } = createMockContext()
		const synth = new PercussionSynth(context)

		// Kick with beater click spawns 3 sources (sub + body + click burst) and harmonic drive.
		synth.setVoiceCustomization("kick", { clickLevel: 0.8, clickTone: 4200, kickDrive: 3 })
		const beforeKick = sources.length
		synth.trigger({ part: "kick", velocity: 1, triggerAt: 6 })
		expect(sources.length - beforeKick).toBe(3)

		// Hat metalSpread shifts the 6 oscillator ratios around their geometric center.
		synth.setVoiceCustomization("hatClosed", { metalSpread: 1.5 })
		const beforeHat = sources.length
		synth.trigger({ part: "hatClosed", velocity: 1, triggerAt: 6.2 })
		expect(sources.length - beforeHat).toBe(6)
		const firstHatFreq = sources[beforeHat].frequency.setValueAtTime.mock.calls[0][0]
		expect(firstHatFreq).not.toBeCloseTo(80, 1)

		// Tom stick attack spawns an extra transient source.
		synth.setVoiceCustomization("tomLow", { stickLevel: 0.6, stickTone: 3000 })
		const beforeTom = sources.length
		synth.trigger({ part: "tomLow", velocity: 1, triggerAt: 6.4 })
		expect(sources.length - beforeTom).toBe(3)

		// Room, master tone, and tuning settings round-trip through export/importPreset.
		synth.setRoom({ kitSend: 0.35, size: 1.8, tone: -0.25, preDelay: 0.025 })
		synth.setMasterTone({
			lowGain: 4,
			midGain: -2,
			highGain: 3,
			busDrive: 0.5,
			bitDepth: 12,
			bandwidth: 12000
		})
		synth.setTuningSettings({
			voicing: "jazz-bebop",
			rootNote: 7,
			temperament: "pelog",
			referencePitch: 442,
			detune: -15,
			pitchHumanize: 8,
			dynamicsAmount: 0.65
		})
		synth.setVoiceCustomization("snare", {
			saturation: 0.4,
			roomSend: 0.6,
			punch: 0.5,
			velocitySensitivity: 0.5
		})
		const snapshot = synth.exportPreset()
		const restored = new PercussionSynth(context)
		restored.importPreset(snapshot)
		expect(restored.getRoom()).toEqual(synth.getRoom())
		expect(restored.getMasterTone()).toEqual(synth.getMasterTone())
		expect(restored.getTuningSettings()).toEqual(synth.getTuningSettings())
		expect(restored.getVoiceCustomization("snare")).toMatchObject({
			saturation: 0.4,
			roomSend: 0.6,
			punch: 0.5,
			velocitySensitivity: 0.5
		})

		// Verify all curated voice, room, master tone and compressor presets stay in range.
		for (const part of EXTENDED_DRUM_PADS.map((p) => p.part)) {
			const specs = new Map(getVoiceParameters(part).map((s) => [s.key, s]))
			for (const voicing of getVoiceVoicings(part)) {
				for (const [key, value] of Object.entries(voicing.patch)) {
					if (typeof value !== "number") {
						continue
					}
					const channelLimit = VOICE_CHANNEL_LIMITS[key as keyof typeof VOICE_CHANNEL_LIMITS]
					const paramSpec = specs.get(key as never)
					const limit = channelLimit ?? paramSpec
					expect(limit, `${part} ${voicing.id} ${key}`).toBeDefined()
					expect(value, `${part} ${voicing.id} ${key}`).toBeGreaterThanOrEqual(limit!.min)
					expect(value, `${part} ${voicing.id} ${key}`).toBeLessThanOrEqual(limit!.max)
				}
			}
		}
		expect(Object.keys(VOICE_VOICINGS).length).toBeGreaterThan(10)
		expect(ROOM_PRESETS.length).toBeGreaterThanOrEqual(5)
		expect(MASTER_TONE_PRESETS.length).toBeGreaterThanOrEqual(5)
		expect(COMPRESSOR_PRESETS.length).toBeGreaterThanOrEqual(4)

		// Snare bite, wireTension, and high drive (up to 12x) apply cleanly across all 4 summed layers.
		synth.resetVoiceCustomization("snare")
		synth.setVoiceCustomization("snare", {
			drive: 11,
			crunchMix: 0.85,
			crunchTone: 13000,
			bite: 0.9,
			wireTension: 0.8
		})
		const beforeSnare = sources.length
		synth.trigger({ part: "snare", velocity: 1, triggerAt: 7 })
		expect(sources.length - beforeSnare).toBe(4)

		synth.destroy()
		restored.destroy()
	})
})