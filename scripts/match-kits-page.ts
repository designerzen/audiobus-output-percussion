import { getDrumKitPreset, type DrumKitPresetId } from "../src/drum-kits.ts"
import { DEFAULT_DRUM_COMPRESSOR_SETTINGS } from "../src/drum-compressor.ts"
import { PercussionSynth } from "../src/percussion-synth.ts"
import { getVoicePreset } from "../src/voice-parameters.ts"

/** Runs inside Chromium for `match-kits.mjs`: compares the engine's drums with recordings. */

const RATE = 48000
type Voice = Record<string, unknown>

/** One setting the search may move. Hertz and times move by ratio, levels by amount. */
export interface Dimension {
	key: string
	min: number
	max: number
	log?: boolean
}

export interface MatchRequest {
	url: string
	kit: DrumKitPresetId
	part: string
	/** Settings the search leaves alone, one start per entry. */
	fixed: Voice[]
	dimensions: Dimension[]
	generations: number
	seconds: number
	/** Whether the drum has no lows, so any in the recording are hum. */
	bright: boolean
	/** Whether the pitch curve is scored as well as the spectrum. */
	tuned: boolean
	seed: number
}

const seeded = (seed: number) => () => {
	seed = (seed + 0x6d2b79f5) | 0
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// --- Hearing -------------------------------------------------------------------------------

const windows = new Map<number, Float64Array>()
function hann(size: number): Float64Array {
	let window = windows.get(size)
	if (!window) {
		window = Float64Array.from(
			{ length: size },
			(_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / size)
		)
		windows.set(size, window)
	}
	return window
}

const twiddles = new Map<number, [Float64Array, Float64Array]>()
function fft(re: Float64Array, im: Float64Array): void {
	const size = re.length
	let table = twiddles.get(size)
	if (!table) {
		table = [new Float64Array(size / 2), new Float64Array(size / 2)]
		for (let index = 0; index < size / 2; index++) {
			table[0][index] = Math.cos((2 * Math.PI * index) / size)
			table[1][index] = -Math.sin((2 * Math.PI * index) / size)
		}
		twiddles.set(size, table)
	}
	for (let index = 1, other = 0; index < size; index++) {
		let bit = size >> 1
		for (; other & bit; bit >>= 1) {
			other ^= bit
		}
		other ^= bit
		if (index < other) {
			;[re[index], re[other]] = [re[other], re[index]]
			;[im[index], im[other]] = [im[other], im[index]]
		}
	}
	for (let length = 2; length <= size; length <<= 1) {
		const half = length >> 1
		const stride = size / length
		for (let from = 0; from < size; from += length) {
			for (let index = 0; index < half; index++) {
				const cos = table[0][index * stride]
				const sin = table[1][index * stride]
				const a = from + index
				const b = a + half
				const real = re[b] * cos - im[b] * sin
				const imaginary = re[b] * sin + im[b] * cos
				re[b] = re[a] - real
				im[b] = im[a] - imaginary
				re[a] += real
				im[a] += imaginary
			}
		}
	}
}

interface Spectrogram {
	bands: number
	frames: number
	hop: number
	power: Float64Array
}

/** Which bins each band adds up, and how much of each. */
const layouts = new Map<string, { from: number; shares: Float64Array }[]>()
function layoutBands(size: number, from: number, perOctave: number) {
	const key = [size, from, perOctave].join()
	let layout = layouts.get(key)
	if (!layout) {
		const bin = RATE / size
		layout = Array.from({ length: Math.floor(Math.log2(17000 / from) * perOctave) }, (_, band) => {
			const low = (from * 2 ** ((band - 0.5) / perOctave)) / bin
			const high = Math.max(low + 1, (from * 2 ** ((band + 0.5) / perOctave)) / bin)
			const first = Math.floor(low)
			return {
				from: first,
				shares: Float64Array.from({ length: Math.ceil(high) - first + 1 }, (_, index) => {
					const at = first + index
					const share = Math.min(at + 0.5, high) - Math.max(at - 0.5, low)
					return Math.min(1, Math.max(0, share)) / size
				})
			}
		})
		layouts.set(key, layout)
	}
	return layout
}

function spectrogram(
	samples: Float32Array,
	size: number,
	hop: number,
	from: number,
	perOctave: number
): Spectrogram {
	const layout = layoutBands(size, from, perOctave)
	const bands = layout.length
	const lead = size >> 1
	const frames = Math.ceil(samples.length / hop)
	const power = new Float64Array(bands * frames)
	const window = hann(size)
	const re = new Float64Array(size)
	const im = new Float64Array(size)
	const even = new Float64Array(lead)
	const odd = new Float64Array(lead)
	const load = (into: Float64Array, start: number) => {
		for (let index = 0; index < size; index++) {
			const at = start + index
			into[index] = at >= 0 && at < samples.length ? samples[at] * window[index] : 0
		}
	}
	// Sound is real, so one transform carries two frames.
	for (let frame = 0; frame < frames; frame += 2) {
		load(re, frame * hop - lead)
		load(im, (frame + 1) * hop - lead)
		fft(re, im)
		for (let index = 0; index < lead; index++) {
			const other = (size - index) % size
			even[index] = ((re[index] + re[other]) ** 2 + (im[index] - im[other]) ** 2) / 4
			odd[index] = ((im[index] + im[other]) ** 2 + (re[other] - re[index]) ** 2) / 4
		}
		for (const [which, bins] of [even, odd].entries()) {
			if (frame + which >= frames) {
				continue
			}
			for (let band = 0; band < bands; band++) {
				const { from: first, shares } = layout[band]
				let sum = 0
				for (let index = 0; index < shares.length && first + index < lead; index++) {
					sum += bins[first + index] * shares[index]
				}
				power[band + (frame + which) * bands] = sum
			}
		}
	}
	return { bands, frames, hop, power }
}

export interface Heard {
	grams: Spectrogram[]
	/** Share of the whole hit's energy below each point of a log frequency scale. */
	below: Float64Array
	energy: number
}

function hear(samples: Float32Array): Heard {
	const grams = [
		spectrogram(samples, 256, 128, 300, 3),
		spectrogram(samples, 1024, 384, 80, 4),
		spectrogram(samples, 4096, 2048, 30, 8)
	]
	const long = spectrogram(samples.subarray(0, 24576), 8192, 4096, 25, 24)
	const below = new Float64Array(long.bands)
	let sum = 0
	for (let band = 0; band < long.bands; band++) {
		for (let frame = 0; frame < long.frames; frame++) {
			sum += long.power[band + frame * long.bands]
		}
		below[band] = sum
	}
	for (let band = 0; band < long.bands; band++) {
		below[band] /= sum || 1
	}
	const energy = grams[1].power.reduce((total, value) => total + value, 0)
	return { grams, below, energy: energy || 1e-20 }
}

/** Pitch every 4 ms, from the time between upward zero crossings, and how loud it is there. */
export interface Melody {
	hertz: Float64Array
	level: Float64Array
}

const STEP = 0.004
export function follow(samples: Float32Array): Melody {
	const steps = Math.ceil(samples.length / RATE / STEP)
	const melody = { hertz: new Float64Array(steps), level: new Float64Array(steps) }
	const smooth = 1 - Math.exp((-2 * Math.PI * 450) / RATE)
	let first = 0
	let second = 0
	let crossing = -1
	let before = 0
	let loudest = 0
	let top = 0
	for (let index = 0; index < samples.length; index++) {
		first += smooth * (samples[index] - first)
		second += smooth * (first - second)
		loudest = Math.max(loudest, Math.abs(second))
		if (before < 0 && second >= 0) {
			const at = index - second / (second - before)
			if (crossing >= 0) {
				const last = Math.min(steps, Math.ceil(at / RATE / STEP))
				for (let step = Math.ceil(crossing / RATE / STEP); step < last; step++) {
					melody.hertz[step] = RATE / (at - crossing)
					melody.level[step] = loudest
				}
				top = Math.max(top, loudest)
			}
			crossing = at
			loudest = 0
		}
		before = second
	}
	for (let step = 0; step < steps; step++) {
		melody.level[step] /= top || 1
	}
	return melody
}

/** Average distance between two pitch curves in octaves, where the first is loud enough to hear. */
function detune(target: Melody, other: Melody): number {
	let sum = 0
	let weights = 0
	for (let step = 0; step < target.hertz.length; step++) {
		if (target.level[step] > 0.03) {
			const weight = Math.sqrt(target.level[step])
			const apart = other.hertz[step]
				? Math.abs(Math.log2(other.hertz[step] / target.hertz[step]))
				: 1
			sum += weight * Math.min(1, apart)
			weights += weight
		}
	}
	return sum / (weights || 1)
}

const RANGE = 55
/** How far apart two hits sound, in dB or so. Loudness is ignored: the kit's balance sets that. */
function distance(target: Heard, other: Heard): number {
	const gain = target.energy / other.energy
	let total = 0
	target.grams.forEach((gram, layer) => {
		const rival = other.grams[layer].power
		let top = 1e-20
		for (const value of gram.power) {
			top = Math.max(top, value)
		}
		let sum = 0
		let weights = 0
		for (let frame = 0; frame < gram.frames; frame++) {
			const seconds = (frame * gram.hop) / RATE
			const recency = 1 / Math.sqrt(0.03 + seconds)
			for (let band = 0; band < gram.bands; band++) {
				const at = band + frame * gram.bands
				const a = Math.max(0, RANGE + 10 * Math.log10(gram.power[at] / top + 1e-12))
				const b = Math.max(0, RANGE + 10 * Math.log10((rival[at] * gain) / top + 1e-12))
				const weight = recency * (Math.max(a, b) / RANGE) ** 2
				sum += weight * Math.abs(a - b)
				weights += weight
			}
		}
		total += sum / (weights || 1) / target.grams.length
	})
	let shift = 0
	for (let band = 0; band < target.below.length; band++) {
		shift += Math.abs(target.below[band] - other.below[band]) / 24
	}
	// An octave out of tune costs as much as 12 dB everywhere.
	return total + 12 * shift
}

// --- Recordings and renders ----------------------------------------------------------------

const recordings = new Map<string, Promise<Float32Array>>()

/** The recording as mono, from its first sound. */
export function record(url: string): Promise<Float32Array> {
	let found = recordings.get(url)
	if (!found) {
		found = (async () => {
			const context = new OfflineAudioContext(1, 1, RATE)
			const buffer = await context.decodeAudioData(await (await fetch(url)).arrayBuffer())
			const mono = new Float32Array(buffer.length)
			for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
				const data = buffer.getChannelData(channel)
				for (let index = 0; index < mono.length; index++) {
					mono[index] += data[index] / buffer.numberOfChannels
				}
			}
			const mean = mono.reduce((sum, value) => sum + value, 0) / mono.length
			let top = 0
			for (let index = 0; index < mono.length; index++) {
				mono[index] -= mean
				top = Math.max(top, Math.abs(mono[index]))
			}
			const start = mono.findIndex((value) => Math.abs(value) > top * 0.03)
			return mono.slice(Math.max(0, start - 24))
		})()
		recordings.set(url, found)
	}
	return found
}

const fit = (samples: Float32Array, seconds: number) => {
	const result = new Float32Array(Math.round(seconds * RATE))
	result.set(samples.subarray(0, result.length))
	return result
}

/** Takes mains hum and rumble out of a recorded cymbal. */
function withoutHum(samples: Float32Array): Float32Array {
	const keep = Math.exp((-2 * Math.PI * 250) / RATE)
	let result = samples
	for (let pass = 0; pass < 3; pass++) {
		const next = new Float32Array(result.length)
		for (let index = 1; index < result.length; index++) {
			next[index] = keep * (next[index - 1] + result[index] - result[index - 1])
		}
		result = next
	}
	return result
}

/**
 * One hit of each voice through the whole engine, with the kit's converters but no bus compressor.
 * They share a context, each on a channel of its own.
 */
export async function play(
	kit: DrumKitPresetId,
	part: string,
	candidates: readonly (Voice | undefined)[],
	seconds: number,
	seed: number
): Promise<Float32Array[]> {
	const frames = Math.round((seconds + 0.01) * RATE)
	const context = new OfflineAudioContext(candidates.length, frames, RATE)
	// Rooms and stereo play no part here, and leaving them out saves most of the work.
	Object.assign(context, { createConvolver: undefined, createStereoPanner: undefined })
	const merger = context.createChannelMerger(candidates.length)
	merger.connect(context.destination)
	const random = Math.random
	Math.random = seeded(seed)
	try {
		candidates.forEach((voice, channel) => {
			const output = context.createGain()
			output.connect(merger, 0, channel)
			const synth = new PercussionSynth(context as unknown as AudioContext, output)
			synth.setVolume(0.2)
			synth.importPreset({
				kitPreset: kit,
				compressor: { ...DEFAULT_DRUM_COMPRESSOR_SETTINGS, compressorEnabled: false }
			})
			if (voice) {
				const voices = (synth as unknown as { kitVoices: Map<string, object> }).kitVoices
				voices.set(part, { ...getVoicePreset(part), ...voice })
			}
			synth.trigger({ part, velocity: 1, triggerAt: 0.01 })
		})
	} finally {
		Math.random = random
	}
	const buffer = await context.startRendering()
	return candidates.map((_, channel) =>
		fit(buffer.getChannelData(channel).subarray(Math.round(0.01 * RATE) - 24), seconds)
	)
}

// --- Search --------------------------------------------------------------------------------

/** Turns a point of the unit cube into settings. `*Share` keys are parts of the length. */
function toVoice(point: readonly number[], dimensions: readonly Dimension[], fixed: Voice): Voice {
	const voice: Voice = { ...fixed }
	dimensions.forEach(({ key, min, max, log }, index) => {
		const share = Math.min(1, Math.max(0, point[index]))
		const value = log ? min * (max / min) ** share : min + (max - min) * share
		voice[key] = Number(value.toPrecision(3))
	})
	const { releaseShare, second, tilt, ...rest } = voice as Record<string, number>
	if (releaseShare !== undefined) {
		rest.release = Number((rest.length * releaseShare).toPrecision(3))
	}
	const list = rest as Voice
	if (second !== undefined) {
		const [first] = list.ratios as number[]
		list.ratios = [first, Math.round(first * second)]
	}
	if (tilt !== undefined) {
		list.frequencies = (list.frequencies as number[]).map((hz) => Math.round(hz * tilt))
	}
	return list
}

const toPoint = (voice: Voice, dimensions: readonly Dimension[]) =>
	dimensions.map(({ key, min, max, log }) => {
		const ratios = voice.ratios as number[] | undefined
		const value =
			key === "second" && ratios
				? ratios[1] / ratios[0]
				: key === "releaseShare"
					? Number(voice.release) / Number(voice.length)
					: Number(voice[key] ?? (key === "tilt" ? 1 : NaN))
		if (!Number.isFinite(value)) {
			return 0.5
		}
		const bounded = Math.min(max, Math.max(min, value))
		const share = log
			? Math.log(bounded / min) / Math.log(max / min)
			: (bounded - min) / (max - min)
		return Math.min(0.97, Math.max(0.03, share))
	})

/** Eigenvectors (columns) and values of a small symmetric matrix, by Jacobi rotation. */
function eigen(matrix: readonly (readonly number[])[]): [number[][], number[]] {
	const size = matrix.length
	const a = matrix.map((row) => [...row])
	const v = matrix.map((_, row) => matrix.map((_, column) => (row === column ? 1 : 0)))
	for (let sweep = 0; sweep < 12; sweep++) {
		let off = 0
		for (let p = 0; p < size; p++) {
			for (let q = p + 1; q < size; q++) {
				off += a[p][q] ** 2
				if (Math.abs(a[p][q]) < 1e-14) {
					continue
				}
				const theta = (a[q][q] - a[p][p]) / (2 * a[p][q])
				const t = (Math.sign(theta) || 1) / (Math.abs(theta) + Math.sqrt(theta ** 2 + 1))
				const c = 1 / Math.sqrt(t ** 2 + 1)
				const s = t * c
				for (let k = 0; k < size; k++) {
					;[a[k][p], a[k][q]] = [c * a[k][p] - s * a[k][q], s * a[k][p] + c * a[k][q]]
				}
				for (let k = 0; k < size; k++) {
					;[a[p][k], a[q][k]] = [c * a[p][k] - s * a[q][k], s * a[p][k] + c * a[q][k]]
				}
				for (let k = 0; k < size; k++) {
					;[v[k][p], v[k][q]] = [c * v[k][p] - s * v[k][q], s * v[k][p] + c * v[k][q]]
				}
			}
		}
		if (off < 1e-16) {
			break
		}
	}
	return [v, a.map((row, index) => Math.max(1e-14, row[index]))]
}

/** Covariance matrix adaptation: finds a low point of `score` inside the unit cube. */
async function search(
	start: number[],
	spread: number,
	generations: number,
	random: () => number,
	score: (points: number[][], generation: number) => Promise<number[]>
): Promise<number[]> {
	const n = start.length
	const lambda = 4 + Math.floor(3 * Math.log(n)) + 4
	const mu = lambda >> 1
	const raw = Array.from({ length: mu }, (_, i) => Math.log(mu + 0.5) - Math.log(i + 1))
	const total = raw.reduce((a, b) => a + b, 0)
	const w = raw.map((value) => value / total)
	const mueff = 1 / w.reduce((a, b) => a + b * b, 0)
	const cc = (4 + mueff / n) / (n + 4 + (2 * mueff) / n)
	const cs = (mueff + 2) / (n + mueff + 5)
	const c1 = 2 / ((n + 1.3) ** 2 + mueff)
	const cmu = Math.min(1 - c1, (2 * (mueff - 2 + 1 / mueff)) / ((n + 2) ** 2 + mueff))
	const damps = 1 + 2 * Math.max(0, Math.sqrt((mueff - 1) / (n + 1)) - 1) + cs
	const chi = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n))
	const gauss = () =>
		Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
	let mean = [...start]
	let sigma = spread
	let pc = new Array<number>(n).fill(0)
	let ps = new Array<number>(n).fill(0)
	let C = start.map((_, row) => start.map((_, column) => (row === column ? 1 : 0)))
	let [B, values] = eigen(C)
	for (let generation = 0; generation < generations && sigma > 0.002; generation++) {
		if (generation % 3 === 0) {
			;[B, values] = eigen(C)
		}
		const D = values.map(Math.sqrt)
		const zs = Array.from({ length: lambda }, () => start.map(gauss))
		const steps = zs.map((z) =>
			start.map((_, row) => D.reduce((sum, d, k) => sum + B[row][k] * d * z[k], 0))
		)
		const points = steps.map((step) => step.map((value, k) => mean[k] + sigma * value))
		const inside = points.map((point) => point.map((x) => Math.min(1, Math.max(0, x))))
		const scores = (await score(inside, generation)).map(
			(value, i) =>
				value + 20 * points[i].reduce((sum, x, k) => sum + (x - inside[i][k]) ** 2, 0)
		)
		const order = scores.map((_, i) => i).sort((a, b) => scores[a] - scores[b])
		const best = order.slice(0, mu)
		const step = start.map((_, k) => best.reduce((sum, i, r) => sum + w[r] * steps[i][k], 0))
		const zmean = start.map((_, k) => best.reduce((sum, i, r) => sum + w[r] * zs[i][k], 0))
		mean = mean.map((value, k) => Math.min(1.02, Math.max(-0.02, value + sigma * step[k])))
		const push = Math.sqrt(cs * (2 - cs) * mueff)
		ps = ps.map(
			(value, row) =>
				(1 - cs) * value + push * zmean.reduce((sum, z, k) => sum + B[row][k] * z, 0)
		)
		const length = Math.sqrt(ps.reduce((sum, value) => sum + value ** 2, 0))
		const steady =
			length / Math.sqrt(1 - (1 - cs) ** (2 * (generation + 1))) / chi < 1.4 + 2 / (n + 1)
		const pull = steady ? Math.sqrt(cc * (2 - cc) * mueff) : 0
		pc = pc.map((value, k) => (1 - cc) * value + pull * step[k])
		C = C.map((row, r) =>
			row.map(
				(value, c) =>
					(1 - c1 - cmu) * value +
					c1 * (pc[r] * pc[c] + (steady ? 0 : cc * (2 - cc) * value)) +
					cmu * best.reduce((sum, i, k) => sum + w[k] * steps[i][r] * steps[i][c], 0)
			)
		)
		sigma = Math.min(0.4, sigma * Math.exp((cs / damps) * (length / chi - 1)))
	}
	return mean.map((x) => Math.min(1, Math.max(0, x)))
}

/** Finds the settings that bring a drum closest to a recording. */
export async function match(request: MatchRequest) {
	const { url, kit, part, fixed, dimensions, generations, seconds, bright, tuned, seed } = request
	const samples = fit(await record(url), seconds)
	const recording = bright ? withoutHum(samples) : samples
	const target = hear(recording)
	const melody = tuned ? follow(recording) : undefined
	const rate = async (candidates: readonly (Voice | undefined)[], one: number) =>
		(await play(kit, part, candidates, seconds, one)).map(
			(samples) =>
				distance(target, hear(samples)) +
				// A semitone out costs 2 dB.
				(melody ? 24 * detune(melody, follow(samples)) : 0)
		)
	const check = async (voice: Voice | undefined) => {
		// Four copies in one render draw different noise.
		const scores = await rate([voice, voice, voice, voice], 101)
		return scores.reduce((sum, score) => sum + score, 0) / scores.length
	}
	const base = {
		...getVoicePreset(part),
		...(getDrumKitPreset(kit).voices as Record<string, Voice>)[part]
	} as Voice
	const refine = (point: number[], start: Voice, spread: number, share: number, extra: number) =>
		search(point, spread, Math.round(generations * share), seeded(seed + extra), (points, turn) =>
			rate(
				points.map((candidate) => toVoice(candidate, dimensions, start)),
				turn + 1 + extra
			)
		)
	const before = await check(undefined)
	let best = { point: [] as number[], start: fixed[0], score: Infinity }
	for (const [index, start] of fixed.entries()) {
		const share = fixed.length > 1 ? 0.4 : 0.6
		const from = toPoint({ ...base, ...start }, dimensions)
		const point = await refine(from, start, 0.2, share, index * 977)
		const score = await check(toVoice(point, dimensions, start))
		if (score < best.score) {
			best = { point, start, score }
		}
	}
	const point = await refine(best.point, best.start, 0.1, 0.6, 5003)
	const refined = toVoice(point, dimensions, best.start)
	const after = await check(refined)
	const voice =
		after < best.score ? refined : toVoice(best.point, dimensions, best.start)
	const [was, is] = (await play(kit, part, [undefined, voice], seconds, 7)).map(
		(samples) => 10 * Math.log10(hear(samples).energy)
	)
	return { voice, before, after: Math.min(after, best.score), gain: was - is }
}

/** What a recording is like, for choosing between takes and checking a match by eye. */
export async function describe(samples: Float32Array) {
	const { grams, below } = hear(fit(samples, 1.5))
	const gram = grams[1]
	const frames: number[] = []
	for (let frame = 0; frame < gram.frames; frame++) {
		let sum = 0
		for (let band = 0; band < gram.bands; band++) {
			sum += gram.power[band + frame * gram.bands]
		}
		frames.push(10 * Math.log10(sum + 1e-12))
	}
	const top = Math.max(...frames)
	const lasts = (drop: number) =>
		(frames.findLastIndex((value) => value > top - drop) * gram.hop) / RATE
	const at = (share: number) =>
		Math.round(25 * 2 ** (below.findIndex((value) => value >= share) / 24))
	return {
		seconds: samples.length / RATE,
		t20: lasts(20),
		t40: lasts(40),
		low: at(0.1),
		middle: at(0.5),
		high: at(0.9)
	}
}

const api = { match, record, play, describe, hear, fit, distance, RATE }
declare global {
	interface Window {
		matcher: typeof api
	}
}
window.matcher = api
