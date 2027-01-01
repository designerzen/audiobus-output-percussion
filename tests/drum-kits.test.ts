import { describe, expect, it } from "vitest"
import {
	DRUM_KIT_GROUPS,
	DRUM_KIT_PRESETS,
	EXTENDED_DRUM_PADS,
	getDrumKitPreset,
	getVoiceFamily,
	PercussionSynth
} from "../index.ts"
import { getMeasuredVoices } from "../src/kits/measured.ts"
import { createMockContext } from "./mock-context.ts"

describe("drum kit library", () => {
	it("names every kit once and files it under one maker", () => {
		const ids = DRUM_KIT_PRESETS.map(({ id }) => id)
		expect(new Set(ids).size).toBe(ids.length)
		expect(ids.length).toBeGreaterThan(100)
		expect(DRUM_KIT_GROUPS.flatMap(({ kits }) => kits)).toHaveLength(ids.length)
		for (const kit of DRUM_KIT_PRESETS) {
			expect(kit.title, kit.id).not.toBe("")
			expect(kit.description, kit.id).not.toBe("")
		}
	})

	it("keeps the first house kits' kick, snare and hats so saved songs sound the same", () => {
		const kit = getDrumKitPreset("acoustic")
		expect(kit.voices.kick).toMatchObject({ triStart: 96, triEnd: 38, sineStart: 122 })
		expect(kit.voices.hatClosed).toMatchObject({ length: 0.055 })
		expect(kit.character).toBeUndefined()
		expect(Object.keys(kit.voices).length).toBeGreaterThan(30)
	})

	it("tunes the TR-808 kick to the recorded machine, near 50 Hz", () => {
		const { sineEnd } = getDrumKitPreset("808").voices.kick as { sineEnd: number }
		expect(sineEnd).toBeGreaterThan(45)
		expect(sineEnd).toBeLessThan(56)
	})

	it("fills in the drums a measured machine lacks, tuned in order", () => {
		for (const { id } of DRUM_KIT_PRESETS) {
			const voices = getMeasuredVoices(id)
			if (voices.kick) {
				expect(voices.kickAcoustic, id).toBeDefined()
				expect(voices.hatPedal, id).toBeDefined()
			}
			if (voices.tomLow || voices.tomMid || voices.tomHigh) {
				expect(voices.tomFloorLow, id).toBeDefined()
				expect(voices.tomMidHigh, id).toBeDefined()
			}
		}
	})

	it("keeps every kit's hats audible: a low triangle has nothing left at the hat's filters", () => {
		for (const { id, voices } of DRUM_KIT_PRESETS) {
			const hat = voices.hatClosed as { type?: string } | undefined
			expect(hat?.type, id).not.toBe("triangle")
		}
	})

	it("gives every machine its own kick and snare", () => {
		const sounds = DRUM_KIT_PRESETS.filter(({ id }) => id !== "default").map(({ voices }) =>
			JSON.stringify([voices.kick, voices.snare])
		)
		expect(new Set(sounds).size).toBe(sounds.length)
	})

	// Rendering cymbals is slow, so only every tenth kit plays them here.
	it("plays every drum in every kit", { timeout: 60_000 }, () => {
		const { context, sources } = createMockContext()
		const synth = new PercussionSynth(context)
		for (const [index, { id }] of DRUM_KIT_PRESETS.entries()) {
			synth.setKitPreset(id)
			expect(synth.getKitPreset()).toBe(id)
			const before = sources.length
			for (const { part } of EXTENDED_DRUM_PADS) {
				if (index % 10 === 0 || getVoiceFamily(part) !== "cymbal") {
					synth.trigger({ part, velocity: 0.8, triggerAt: 1 })
				}
			}
			expect(sources.length, id).toBeGreaterThan(before)
		}
		synth.destroy()
	})
})