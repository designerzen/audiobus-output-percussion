import { DRUM_KIT_PRESETS, type DrumKitPresetId } from "../../src/drum-kits.ts"
import { DEFAULT_DRUM_COMPRESSOR_SETTINGS } from "../../src/drum-compressor.ts"
import { getPartBalance } from "../../src/kit-balance.ts"
import { KIT_TRIMS } from "../../src/level-trims.ts"
import { PercussionSynth } from "../../src/percussion-synth.ts"
import type { PercussionHit, PercussionKitSnapshot } from "../../src/percussion-types.ts"
import { getPartForFamily, type VoiceFamily } from "../../src/voice-parameters.ts"
import { VOICE_VOICINGS } from "../../src/voice-voicings.ts"

/** Runs inside a real browser, so the drums go through its own Web Audio engine. */

const SAMPLE_RATE = 48000

type RenderHit = Omit<PercussionHit, "triggerAt" | "velocity"> & { at: number; velocity?: number }

export interface RenderOptions {
	hits: readonly RenderHit[]
	seconds: number
	kit?: DrumKitPresetId
	snapshot?: Partial<PercussionKitSnapshot>
	volume?: number
	/** Same seed, same noise. */
	seed?: number
}

const seeded = (seed: number) => () => {
	seed = (seed + 0x6d2b79f5) | 0
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export async function render(options: RenderOptions): Promise<Float32Array[]> {
	const { hits, seconds, kit, snapshot, volume = 0.55, seed = 1 } = options
	const context = new OfflineAudioContext(2, Math.ceil(seconds * SAMPLE_RATE), SAMPLE_RATE)
	const random = Math.random
	// Everything random is drawn while scheduling, so renders can run side by side.
	Math.random = seeded(seed)
	try {
		const synth = new PercussionSynth(context as unknown as AudioContext)
		synth.setVolume(volume)
		synth.importPreset({ ...(kit ? { kitPreset: kit } : {}), ...snapshot })
		for (const { at, velocity = 1, ...hit } of hits) {
			synth.trigger({ ...hit, velocity, triggerAt: at })
		}
	} finally {
		Math.random = random
	}
	const buffer = await context.startRendering()
	return [buffer.getChannelData(0), buffer.getChannelData(1)]
}

export const slice = (samples: Float32Array, from: number, to: number): Float32Array =>
	samples.subarray(Math.round(from * SAMPLE_RATE), Math.round(to * SAMPLE_RATE))

export const peak = (samples: Float32Array): number =>
	samples.reduce((highest, sample) => Math.max(highest, Math.abs(sample)), 0)

export function rms(samples: Float32Array): number {
	let sum = 0
	// A plain loop: the level script calls this on hundreds of millions of samples.
	for (let index = 0; index < samples.length; index++) {
		sum += samples[index] * samples[index]
	}
	return Math.sqrt(sum / samples.length)
}

export const decibels = (level: number): number => 20 * Math.log10(Math.max(1e-9, level))

/** 1 for identical shapes, about 0 for unrelated ones. */
export function similarity(a: Float32Array, b: Float32Array): number {
	let ab = 0
	let aa = 0
	let bb = 0
	for (let index = 0; index < Math.min(a.length, b.length); index++) {
		ab += a[index] * b[index]
		aa += a[index] ** 2
		bb += b[index] ** 2
	}
	return ab / Math.sqrt(aa * bb || 1)
}

/** Power of each overlapping 400 ms block, weighted for hearing as ITU-R BS.1770 describes. */
async function weightedBlocks(channels: readonly Float32Array[]): Promise<number[]> {
	const context = new OfflineAudioContext(channels.length, channels[0].length, SAMPLE_RATE)
	const buffer = context.createBuffer(channels.length, channels[0].length, SAMPLE_RATE)
	channels.forEach((samples, channel) => buffer.copyToChannel(new Float32Array(samples), channel))
	const source = context.createBufferSource()
	source.buffer = buffer
	// The standard publishes these two sections for 48 kHz.
	const shelf = context.createIIRFilter(
		[1.53512485958697, -2.69169618940638, 1.19839281085285],
		[1, -1.69065929318241, 0.73248077421585]
	)
	const highpass = context.createIIRFilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621])
	source.connect(shelf).connect(highpass).connect(context.destination)
	source.start()
	const weighted = await context.startRendering()
	const window = 0.4 * SAMPLE_RATE
	const blocks: number[] = []
	for (let from = 0; from + window <= weighted.length; from += window / 4) {
		let power = 0
		for (let channel = 0; channel < channels.length; channel++) {
			power += rms(weighted.getChannelData(channel).subarray(from, from + window)) ** 2
		}
		blocks.push(power)
	}
	return blocks
}

const lufs = (power: number) => -0.691 + 10 * Math.log10(Math.max(1e-12, power))

/** Loudest 400 ms, in LUFS. Suits single hits. */
export async function hitLoudness(channels: readonly Float32Array[]): Promise<number> {
	return lufs(Math.max(...(await weightedBlocks(channels))))
}

/** Gated loudness of a whole passage, in LUFS. */
export async function loudness(channels: readonly Float32Array[]): Promise<number> {
	const blocks = await weightedBlocks(channels)
	const mean = (powers: number[]) =>
		powers.reduce((sum, power) => sum + power, 0) / Math.max(1, powers.length)
	const audible = blocks.filter((power) => lufs(power) > -70)
	const gate = lufs(mean(audible)) - 10
	return lufs(mean(audible.filter((power) => lufs(power) > gate)))
}

/** Two bars that use the drums most songs lean on, for comparing whole kits. */
export function referenceGroove(bpm = 110): { hits: RenderHit[]; seconds: number } {
	const step = 60 / bpm / 4
	const hits: RenderHit[] = []
	const lay = (part: string, steps: readonly number[], velocity: number) => {
		for (const at of steps) {
			hits.push({ part, at: 0.1 + at * step, velocity })
		}
	}
	lay("kick", [0, 6, 8, 16, 22, 24, 27], 0.95)
	lay("snare", [4, 12, 20, 28], 0.95)
	lay(
		"hatClosed",
		Array.from({ length: 16 }, (_, index) => index * 2).filter((at) => at !== 14 && at !== 30),
		0.7
	)
	lay("hatOpen", [14, 30], 0.75)
	lay("clap", [12, 28], 0.6)
	lay("tomLow", [29], 0.8)
	lay("tomHigh", [31], 0.8)
	hits.sort((a, b) => a.at - b.at)
	return { hits, seconds: 0.1 + 32 * step + 0.4 }
}

const api = {
	compressor: DEFAULT_DRUM_COMPRESSOR_SETTINGS,
	SAMPLE_RATE,
	kitIds: DRUM_KIT_PRESETS.map(({ id }) => id),
	kitTrims: KIT_TRIMS,
	getPartBalance,
	voicings: Object.entries(VOICE_VOICINGS).flatMap(([family, voicings]) =>
		voicings.map(({ id, patch }) => ({
			key: `${family}/${id}`,
			part: getPartForFamily(family as VoiceFamily),
			patch
		}))
	),
	render,
	slice,
	peak,
	rms,
	decibels,
	similarity,
	loudness,
	hitLoudness,
	referenceGroove
}

export type DrumRenders = typeof api

declare global {
	interface Window {
		drums: DrumRenders
	}
}

window.drums = api