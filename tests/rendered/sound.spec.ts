import { expect, test } from "@playwright/test"
import type {} from "./render.ts"

test.beforeEach(async ({ page }) => {
	await page.goto("/tests/rendered/index.html")
	await page.waitForFunction(() => window.drums)
})

test("a closed hat lets the open one ring, then shuts it without a cut", async ({ page }) => {
	const levels = await page.evaluate(async () => {
		const { render, slice, rms, decibels } = window.drums
		const open = { part: "hatOpen", at: 0.1 }
		const snapshot = { compressor: { ...window.drums.compressor, compressorEnabled: false } }
		const [alone] = await render({ hits: [open], seconds: 0.5, snapshot })
		const [choked] = await render({
			hits: [open, { part: "hatPedal", at: 0.2, velocity: 0.0002 }],
			seconds: 0.5,
			snapshot
		})
		const level = (samples: Float32Array, from: number, to: number) =>
			decibels(rms(slice(samples, from, to)))
		return {
			before: level(choked, 0.17, 0.2) - level(alone, 0.17, 0.2),
			during: level(choked, 0.201, 0.203) - level(alone, 0.201, 0.203),
			after: level(choked, 0.21, 0.24) - level(alone, 0.21, 0.24)
		}
	})
	expect(Math.abs(levels.before)).toBeLessThan(0.5)
	expect(levels.during).toBeGreaterThan(-12)
	expect(levels.after).toBeLessThan(-30)
})

test("drums start the same wherever they fall, and their noise never repeats", async ({ page }) => {
	const similar = await page.evaluate(async () => {
		const { render, slice, similarity } = window.drums
		// Sample positions 0, 64 and 100 inside the browser's 128-sample blocks.
		const starts = [4800, 28864, 52836].map((sample) => sample / window.drums.SAMPLE_RATE)
		const compare = async (part: string) => {
			const [samples] = await render({
				hits: starts.map((at) => ({ part, at })),
				seconds: 1.4
			})
			const [first, second, third] = starts.map((at) => slice(samples, at, at + 0.08))
			return Math.min(similarity(first, second), similarity(second, third))
		}
		return {
			kick: await compare("kick"),
			tom: await compare("tomLow"),
			hat: await compare("hatClosed"),
			clap: await compare("clap")
		}
	})
	expect(similar.kick).toBeGreaterThan(0.99)
	expect(similar.tom).toBeGreaterThan(0.98)
	expect(similar.hat).toBeLessThan(0.9)
	expect(similar.clap).toBeLessThan(0.3)
})

test("the ceiling stops a hot mix clipping and leaves a normal one alone", async ({ page }) => {
	const result = await page.evaluate(async () => {
		const { render, peak, slice, similarity, referenceGroove } = window.drums
		const loud = await render({
			...referenceGroove(),
			volume: 1,
			snapshot: { compressor: { ...window.drums.compressor, compressorMakeupGain: 24 } }
		})
		const hits = [{ part: "tomLow", at: 0.1 }]
		const [quiet] = await render({ hits, seconds: 0.6, volume: 0.05 })
		const [normal] = await render({ hits, seconds: 0.6, volume: 0.4 })
		return {
			peak: Math.max(...loud.map(peak)),
			normalPeak: peak(normal),
			shape: similarity(slice(quiet, 0.1, 0.6), slice(normal, 0.1, 0.6))
		}
	})
	expect(result.peak).toBeGreaterThan(0.9)
	expect(result.peak).toBeLessThan(1)
	expect(result.normalPeak).toBeLessThan(0.8)
	expect(result.shape).toBeGreaterThan(0.9999)
})

test("the snare fader changes its level and not its drive", async ({ page }) => {
	const result = await page.evaluate(async () => {
		const { render, rms, similarity, voicings } = window.drums
		const { patch } = voicings.find(({ key }) => key === "snare/crunchy-cut")!
		const play = async (level: number) =>
			(
				await render({
					hits: [{ part: "snare", at: 0.1 }],
					seconds: 0.6,
					volume: 0.2,
					snapshot: {
						compressor: { ...window.drums.compressor, compressorEnabled: false },
						voices: { snare: { ...patch, level } }
					}
				})
			)[0]
		const [full, half] = [await play(0.8), await play(0.4)]
		return { shape: similarity(full, half), ratio: rms(half) / rms(full) }
	})
	expect(result.shape).toBeGreaterThan(0.999)
	expect(result.ratio).toBeCloseTo(0.5, 1)
})

test("touching a mixer control does not make the drum jump", async ({ page }) => {
	const steps = await page.evaluate(async () => {
		const { render, rms, decibels } = window.drums
		const play = async (part: string, custom: object) => {
			const channels = await render({
				hits: [{ part, at: 0.1 }],
				seconds: 0.8,
				volume: 0.2,
				snapshot: {
					compressor: { ...window.drums.compressor, compressorEnabled: false },
					voices: { [part]: custom }
				}
			})
			return channels.map((samples) => decibels(rms(samples)))
		}
		const difference = async (part: string, custom: object) => {
			const untouched = await play(part, {})
			const touched = await play(part, custom)
			return Math.max(...touched.map((level, side) => Math.abs(level - untouched[side])))
		}
		return {
			tomFader: await difference("tomLow", { level: 0.999 }),
			tomDrive: await difference("tomLow", { saturation: 0.01 }),
			kickFader: await difference("kick", { level: 0.999 }),
			kickPan: await difference("kick", { pan: 0 }),
			hatFader: await difference("hatClosed", { level: 0.999 })
		}
	})
	for (const [control, step] of Object.entries(steps)) {
		expect(step, control).toBeLessThan(0.5)
	}
})

test("every kit plays as loud as the Studio kit", async ({ page }) => {
	test.setTimeout(240_000)
	const kits = await page.evaluate(async () => {
		const { render, loudness, peak, referenceGroove, kitIds } = window.drums
		const groove = referenceGroove()
		const measured: { kit: string; loudness: number; peak: number }[] = []
		for (const kit of kitIds) {
			const channels = await render({ ...groove, kit, snapshot: { snareReverb: 0.18 } })
			measured.push({
				kit,
				loudness: await loudness(channels),
				peak: Math.max(...channels.map(peak))
			})
		}
		return measured
	})
	const studio = kits.find(({ kit }) => kit === "default")!.loudness
	// Four quiet kits with tall peaks stay up to 2 dB lower so they do not clip.
	const off = kits.filter(({ loudness }) => !(loudness < studio + 0.5 && loudness > studio - 2.5))
	expect(off, "run `pnpm levels` after changing a kit").toEqual([])
	expect(Math.max(...kits.map(({ peak }) => peak))).toBeLessThan(1)
})

test("every kit puts its snare and hats within reach of its kick", async ({ page }) => {
	test.setTimeout(240_000)
	const kits = await page.evaluate(async () => {
		const { render, hitLoudness, kitIds, compressor } = window.drums
		const measure = async (kit: (typeof kitIds)[number]) => {
			const [kick, snare, hat, open] = await Promise.all(
				["kick", "snare", "hatClosed", "hatOpen"].map(async (part) =>
					hitLoudness(
						await render({
							kit,
							hits: [{ part, at: 0.1 }],
							seconds: 0.9,
							volume: 0.05,
							snapshot: { compressor: { ...compressor, compressorEnabled: false } }
						})
					)
				)
			)
			return { kit, snare: snare - kick, hat: hat - kick, open: open - kick }
		}
		const measured: Awaited<ReturnType<typeof measure>>[] = []
		for (const kit of kitIds) {
			measured.push(await measure(kit))
		}
		return measured
	})
	const outside = kits.filter(
		({ snare, hat, open }) =>
			Math.abs(snare + 4) > 7 || Math.abs(hat + 14) > 7 || Math.abs(open + 8) > 8
	)
	expect(outside, "run `pnpm levels` after changing a kit").toEqual([])
})

test("the voicings of a family play equally loud", async ({ page }) => {
	test.setTimeout(120_000)
	const voicings = await page.evaluate(async () => {
		const { render, hitLoudness, voicings } = window.drums
		const measured: { key: string; level: number; loudness: number }[] = []
		for (const { key, part, patch } of voicings) {
			const channels = await render({
				hits: [{ part, at: 0.1 }],
				seconds: 1.5,
				volume: 0.05,
				snapshot: {
					compressor: { ...window.drums.compressor, compressorEnabled: false },
					voices: { [part]: patch }
				}
			})
			measured.push({ key, level: patch.level!, loudness: await hitLoudness(channels) })
		}
		return measured
	})
	const familyOf = ({ key }: { key: string }) => key.split("/")[0]
	for (const family of new Set(voicings.map(familyOf))) {
		// A fader at its limit could not reach the others.
		const levels = voicings
			.filter((voicing) => familyOf(voicing) === family)
			.filter(({ level }) => level > 0.1 && level < 2)
			.map(({ loudness }) => loudness)
		expect(Math.max(...levels) - Math.min(...levels), family).toBeLessThan(2.5)
	}
})