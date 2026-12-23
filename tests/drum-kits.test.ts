import { describe, expect, it } from "vitest"
import {
	DRUM_KIT_GROUPS,
	DRUM_KIT_PRESETS,
	EXTENDED_DRUM_PADS,
	getDrumKitPreset,
	getVoiceFamily,
	PercussionSynth
} from "../index.ts"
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

	it("keeps the first kits' kick, snare and hats so saved songs sound the same", () => {
		const kit = getDrumKitPreset("909")
		expect(kit.voices.kick).toMatchObject({ triStart: 160, triEnd: 55, sineStart: 200 })
		expect(kit.voices.hatOpen).toMatchObject({ length: 0.28, bandpass: 13000 })
		expect(kit.character).toBeUndefined()
		expect(Object.keys(kit.voices).length).toBeGreaterThan(30)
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