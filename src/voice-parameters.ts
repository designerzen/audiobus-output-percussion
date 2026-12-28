import {
	CHIME_PRESETS,
	CLACK_PRESETS,
	CLAP_PRESETS,
	COWBELL_PRESETS,
	COWBELL_VOICE,
	ELECTRONIC_PERCUSSION_PRESETS,
	FRICTION_DRUM_PRESETS,
	HAND_DRUM_PRESETS,
	HAT_VOICE_PRESETS,
	HIHAT_PRESETS,
	JINGLE_PRESETS,
	KICK_PRESETS,
	SCRAPE_PRESETS,
	SHAKER_PRESETS,
	SNARE_PRESETS,
	TOM_PRESETS,
	TRIANGLE_PRESETS,
	WHISTLE_PRESETS
} from "./percussion-presets.ts"
import type { VoiceCustomization, VoiceParameterKey } from "./percussion-types.ts"

export type VoiceFamily =
	| "kick"
	| "snare"
	| "hat"
	| "clack"
	| "clap"
	| "tom"
	| "hand"
	| "friction"
	| "whistle"
	| "electronic"
	| "scrape"
	| "triangle"
	| "chime"
	| "jingle"
	| "bell"
	| "cowbell"
	| "cymbal"
	| "shaker"

/** One editable synthesis setting. Limits are in engine units; `scale` converts them for display. */
export interface VoiceParameterSpec {
	readonly key: VoiceParameterKey
	readonly label: string
	readonly min: number
	readonly max: number
	readonly step: number
	readonly unit?: string
	readonly scale?: number
	/** Value the engine uses when a preset leaves the setting out. */
	readonly initial?: number
}

type SpecOptions = Pick<VoiceParameterSpec, "unit" | "scale" | "initial">
const spec = (
	key: VoiceParameterKey,
	label: string,
	min: number,
	max: number,
	step: number,
	options: SpecOptions = {}
): VoiceParameterSpec => Object.freeze({ key, label, min, max, step, ...options })

const hertz = (
	key: VoiceParameterKey,
	label: string,
	min: number,
	max: number,
	step = 1,
	initial?: number
) => spec(key, label, min, max, step, { unit: "Hz", ...(initial === undefined ? {} : { initial }) })
const percent = (key: VoiceParameterKey, label: string, max = 1, initial?: number) =>
	spec(key, label, 0, max, 0.005, {
		unit: "%",
		scale: 100,
		...(initial === undefined ? {} : { initial })
	})
const milliseconds = (
	key: VoiceParameterKey,
	label: string,
	min: number,
	max: number,
	step = 0.001,
	initial?: number
) =>
	spec(key, label, min, max, step, {
		unit: "ms",
		scale: 1000,
		...(initial === undefined ? {} : { initial })
	})
const resonance = (key: VoiceParameterKey = "bandpassQ", max = 12, initial?: number) =>
	spec(key, "Resonance", 0.1, max, 0.01, {
		unit: "Q",
		...(initial === undefined ? {} : { initial })
	})

/** The synthesis settings each family of drums responds to, in signal order. */
export const VOICE_PARAMETERS: Readonly<Record<VoiceFamily, readonly VoiceParameterSpec[]>> =
	Object.freeze({
		kick: [
			hertz("sineStart", "Punch pitch", 40, 400),
			hertz("sineEnd", "Sub pitch", 20, 120),
			milliseconds("pitchDecay", "Pitch sweep", 0.01, 0.4),
			percent("subGain", "Sub weight", 1.5),
			percent("bodyGain", "Body punch", 1.5),
			hertz("triStart", "Body strike", 30, 450),
			hertz("triEnd", "Body tail", 20, 180),
			percent("bodyLengthRatio", "Body length", 1, 0.42),
			percent("sustain", "Sub sustain", 1, 0.85),
			milliseconds("attack", "Attack", 0.0002, 0.03, 0.0002, 0.002),
			percent("clickLevel", "Beater click", 1.5, 0),
			hertz("clickTone", "Beater tone", 800, 10000, 20, 3200),
			spec("kickDrive", "Harmonic drive", 1, 8, 0.05, { unit: "×", initial: 1 })
		],
		snare: [
			hertz("triStart", "Strike pitch", 80, 500),
			hertz("triEnd", "Body pitch", 50, 350),
			percent("bodyLevel", "Body", 1.5),
			milliseconds("bodyLength", "Body ring", 0.02, 0.4),
			milliseconds("bodyPitchDecay", "Pitch drop", 0.01, 0.3),
			percent("shellLevel", "Shell ring", 1.5),
			spec("shellRatio", "Shell interval", 1, 3.5, 0.01, { unit: "×" }),
			percent("crackLevel", "Stick crack", 1.5),
			hertz("crackFrequency", "Crack tone", 1000, 10000, 20),
			percent("noiseLevel", "Wires", 1.5),
			hertz("bandpassStart", "Wire attack tone", 400, 8000, 10),
			hertz("bandpassEnd", "Wire tail tone", 800, 12000, 10),
			hertz("highpassStart", "Wire tightness", 200, 6000, 10),
			percent("wireTension", "Wire snap", 1, 0.5),
			spec("drive", "Crunch drive", 1, 12, 0.1, { unit: "×" }),
			percent("crunchMix", "Crunch mix"),
			hertz("crunchTone", "Crunch filter", 1500, 16000, 50),
			percent("bite", "Mix bite", 1, 0)
		],
		hat: [
			hertz("fundamental", "Metal pitch", 20, 120),
			spec("metalSpread", "Metal spread", 0.5, 2, 0.01, { unit: "×", initial: 1 }),
			percent("metallicGain", "Metal", 0.5),
			percent("noiseGain", "Air", 0.3, 0),
			milliseconds("attack", "Attack", 0.0002, 0.04, 0.0002, 0.0005),
			percent("sustain", "Sizzle hold", 1, 0.7),
			hertz("bandpass", "Focus", 2000, 18000, 50),
			resonance("bandpassQ", 8, 0.7),
			hertz("highpass", "Low cut", 1000, 14000, 50),
			hertz("lowpass", "High cut", 3000, 20000, 50)
		],
		clack: [
			spec("octave", "Wood pitch", 0.25, 5, 0.01, { unit: "×", initial: 1 }),
			hertz("bandpass", "Focus", 200, 12000, 10),
			resonance(),
			hertz("highpass", "Low cut", 20, 12000, 10)
		],
		clap: [
			spec("burstSpread", "Hand spread", 0, 4, 0.05, { unit: "×", initial: 1 }),
			milliseconds("burstDecay", "Clap length", 0.002, 0.04, 0.0005),
			percent("burstFloor", "Blur"),
			percent("tailLevel", "Room tail"),
			percent("noiseLevel", "Presence", 1.5, 0.72),
			hertz("bandpass", "Focus", 400, 6000, 10),
			resonance(),
			hertz("highpass", "Low cut", 20, 4000, 10)
		],
		tom: [
			spec("pitchStartRatio", "Pitch punch", 0.5, 3, 0.01, { unit: "×" }),
			spec("pitchEndRatio", "Tail pitch", 0.5, 2, 0.01, { unit: "×" }),
			milliseconds("pitchDecay", "Pitch sweep", 0.01, 0.6),
			milliseconds("attack", "Mallet attack", 0.0002, 0.03, 0.0002, 0.001),
			percent("bodyLevel", "Body", 1.5, 1),
			percent("shellLevel", "Shell ring", 1.5, 1),
			percent("stickLevel", "Stick attack", 1.5, 0),
			hertz("stickTone", "Stick tone", 800, 8000, 20, 2800),
			percent("sustain", "Sustain")
		],
		hand: [
			hertz("frequency", "Skin pitch", 50, 1200, 1),
			spec("pitchBend", "Skin bend", 0.5, 3, 0.01, { unit: "×" }),
			milliseconds("pitchBendTime", "Bend time", 0.002, 0.2),
			milliseconds("attack", "Strike softness", 0.0005, 0.04, 0.0005, 0.001),
			percent("sustain", "Skin ring", 1, 0.35),
			percent("overtoneLevel", "Overtone"),
			spec("overtoneRatio", "Overtone pitch", 1, 4, 0.01, { unit: "×" }),
			percent("noiseLevel", "Slap", 1.5),
			hertz("noiseFrequency", "Slap tone", 300, 12000, 10)
		],
		friction: [
			hertz("startFrequency", "Start pitch", 80, 1200),
			hertz("endFrequency", "End pitch", 80, 1200),
			percent("overtoneLevel", "Overtone"),
			percent("noiseLevel", "Rub noise"),
			hertz("noiseFrequency", "Rub tone", 300, 8000, 10)
		],
		whistle: [
			hertz("startFrequency", "Start pitch", 400, 4000, 5),
			hertz("endFrequency", "End pitch", 400, 4000, 5),
			spec("secondRatio", "Pea beating", 1, 1.08, 0.001, { unit: "×" }),
			percent("breathLevel", "Breath"),
			hertz("breathFrequency", "Breath tone", 1000, 12000, 50)
		],
		electronic: [
			hertz("startFrequency", "Start pitch", 40, 4000, 5),
			hertz("endFrequency", "End pitch", 20, 2000, 5),
			spec("overtoneRatio", "Overtone pitch", 1, 6, 0.001, { unit: "×" }),
			percent("overtoneLevel", "Overtone"),
			percent("noiseLevel", "Noise"),
			hertz("noiseFrequency", "Noise tone", 300, 12000, 10)
		],
		scrape: [
			spec("strokes", "Ridges", 1, 40, 1),
			milliseconds("spacing", "Ridge gap", 0.004, 0.08, 0.0005),
			percent("bodyLevel", "Body"),
			hertz("bodyFrequency", "Body pitch", 100, 3000, 5),
			hertz("bandpass", "Focus", 400, 12000, 10),
			resonance(),
			hertz("highpass", "Low cut", 20, 6000, 10)
		],
		triangle: [
			hertz("frequency", "Strike pitch", 800, 8000, 10),
			percent("sustain", "Ring"),
			percent("reverb", "Room"),
			hertz("highpass", "Low cut", 200, 8000, 10),
			spec("modeVariation", "Shimmer", 0, 60, 1, { unit: "ct" })
		],
		chime: [
			hertz("frequency", "Lowest bar", 200, 4000, 5),
			milliseconds("stagger", "Strum", 0, 0.2),
			spec("pitchVariation", "Drift", 0, 120, 1, { unit: "ct" }),
			hertz("highpass", "Low cut", 20, 4000, 10)
		],
		jingle: [
			percent("noiseLevel", "Rattle"),
			milliseconds("attack", "Attack", 0, 0.05, 0.0005),
			hertz("bandpass", "Focus", 800, 14000, 50),
			resonance(),
			hertz("highpass", "Low cut", 100, 8000, 10)
		],
		bell: [
			hertz("bandpass", "Strike tone", 400, 12000, 10),
			resonance("q", 20),
			spec("filterSweep", "Tone fall", 0.2, 1.5, 0.01, { unit: "%", scale: 100 }),
			spec("pitchSweep", "Ping", 0, 200, 1, { unit: "ct" }),
			percent("sustain", "Ring")
		],
		cowbell: [
			hertz("startFrequency", "High mode", 200, 3000),
			hertz("endFrequency", "Low mode", 100, 2000),
			hertz("bandpassStart", "Strike tone", 200, 6000, 10),
			hertz("bandpassEnd", "Tail tone", 200, 6000, 10),
			resonance("bandpassQ", 12, 1)
		],
		cymbal: [
			hertz("fundamental", "Metal pitch", 15, 180, 1),
			percent("metallicGain", "Bronze ring", 1.5),
			percent("noiseGain", "Air wash", 0.6),
			percent("sustain", "Wash"),
			milliseconds("attack", "Attack", 0, 0.2, 0.0005),
			hertz("bandpass", "Focus", 1000, 18000, 50),
			resonance("bandpassQ", 6),
			hertz("highpass", "Low cut", 200, 14000, 50),
			hertz("lowpass", "High cut", 2000, 20000, 50)
		],
		shaker: [
			percent("fineLevel", "Grain", 1.5),
			percent("coarseLevel", "Seeds", 1.5),
			percent("bodyLevel", "Gourd"),
			hertz("bandpass", "Grain tone", 1000, 14000, 50),
			hertz("seedFrequency", "Seed tone", 400, 8000, 10),
			hertz("bodyFrequency", "Gourd pitch", 100, 4000, 10),
			percent("panWidth", "Hand movement")
		]
	})

/** The channel settings every drum shares, whatever its synthesis engine. */
export const VOICE_CHANNEL_LIMITS = Object.freeze({
	level: { min: 0, max: 2, initial: 1 },
	trim: { min: 0.05, max: 8, initial: 1 },
	tuning: { min: -24, max: 24, initial: 0 },
	fineTuning: { min: -100, max: 100, initial: 0 },
	decay: { min: 0.15, max: 3, initial: 1 },
	tone: { min: -1, max: 1, initial: 0 },
	pan: { min: -1, max: 1, initial: 0 },
	saturation: { min: 0, max: 1, initial: 0 },
	roomSend: { min: 0, max: 1, initial: 0 },
	punch: { min: -1, max: 1, initial: 0 },
	velocitySensitivity: { min: 0, max: 1, initial: 1 }
})
export type VoiceChannelKey = keyof typeof VOICE_CHANNEL_LIMITS

type PresetTable = Readonly<Record<string, object>>
const FAMILY_PRESETS: ReadonlyArray<readonly [VoiceFamily, PresetTable]> = [
	["kick", KICK_PRESETS],
	["snare", SNARE_PRESETS],
	["hat", HAT_VOICE_PRESETS],
	["cowbell", { cowbell: COWBELL_VOICE }],
	["clack", CLACK_PRESETS],
	["clap", CLAP_PRESETS],
	["tom", TOM_PRESETS],
	["hand", HAND_DRUM_PRESETS],
	["friction", FRICTION_DRUM_PRESETS],
	["whistle", WHISTLE_PRESETS],
	["electronic", ELECTRONIC_PERCUSSION_PRESETS],
	["scrape", SCRAPE_PRESETS],
	["triangle", TRIANGLE_PRESETS],
	["chime", CHIME_PRESETS],
	["jingle", JINGLE_PRESETS],
	["bell", COWBELL_PRESETS],
	["cymbal", HIHAT_PRESETS],
	["shaker", SHAKER_PRESETS]
]

const VOICES = new Map<string, { family: VoiceFamily; preset: object }>()
for (const [family, presets] of FAMILY_PRESETS) {
	for (const [part, preset] of Object.entries(presets)) {
		if (!VOICES.has(part)) {
			VOICES.set(part, { family, preset })
		}
	}
}

/** The part's own preset, before any kit or customization. */
export function getVoicePreset(part: string): object | undefined {
	return VOICES.get(part)?.preset
}

export function getVoiceFamily(part: string): VoiceFamily | undefined {
	return VOICES.get(part)?.family
}

/** A typical drum of the family, for measuring sounds that suit all of them. */
export function getPartForFamily(family: VoiceFamily): string {
	return Object.keys(FAMILY_PRESETS.find(([name]) => name === family)![1])[0]
}

export function getVoiceParameters(part: string): readonly VoiceParameterSpec[] {
	const family = getVoiceFamily(part)
	return family ? VOICE_PARAMETERS[family] : []
}

/** Primary resting fundamental frequency (in Hz) of a pitched drum, or undefined if unpitched. */
export function getVoiceBaseFrequency(
	part: string,
	preset: object | undefined = VOICES.get(part)?.preset
): number | undefined {
	const family = getVoiceFamily(part)
	const data = (preset ?? VOICES.get(part)?.preset) as Record<string, unknown> | undefined
	if (!family || !data) {
		return undefined
	}
	switch (family) {
		case "kick":
			return typeof data.sineEnd === "number" ? data.sineEnd : undefined
		case "snare":
			return typeof data.triEnd === "number" ? data.triEnd : undefined
		case "tom":
			return typeof data.sineEnd === "number"
				? data.sineEnd * (typeof data.pitchEndRatio === "number" ? data.pitchEndRatio : 1)
				: undefined
		case "hand":
		case "triangle":
		case "chime":
			return typeof data.frequency === "number" ? data.frequency : undefined
		case "cowbell":
		case "electronic":
		case "friction":
		case "whistle":
			return typeof data.endFrequency === "number" ? data.endFrequency : undefined
		case "bell":
			return typeof data.fundamental === "number" && Array.isArray(data.ratios)
				? data.fundamental * Number(data.ratios[0] ?? 1)
				: undefined
		case "clack":
			return typeof data.octave === "number" && Array.isArray(data.ratios)
				? data.octave * Number(data.ratios[0] ?? 500)
				: undefined
		default:
			return undefined
	}
}

/** Starting value of every editable setting, read from `preset` or the part's own preset. */
export function getVoiceParameterDefaults(
	part: string,
	preset: object | undefined = VOICES.get(part)?.preset
): Partial<Record<VoiceParameterKey, number>> {
	const defaults: Partial<Record<VoiceParameterKey, number>> = {}
	for (const { key, initial, min } of getVoiceParameters(part)) {
		const value = (preset as Record<string, unknown> | undefined)?.[key]
		defaults[key] = typeof value === "number" ? value : (initial ?? min)
	}
	return defaults
}

/** The preset itself when nothing is customised, so an untouched voice costs no allocation. */
export function applyVoiceParameters<T extends object>(
	part: string,
	preset: T,
	custom: Readonly<VoiceCustomization> | undefined
): T {
	if (!custom) {
		return preset
	}
	let result = preset
	for (const { key } of getVoiceParameters(part)) {
		const value = custom[key]
		if (value !== undefined) {
			if (result === preset) {
				result = { ...preset }
			}
			;(result as Record<string, unknown>)[key] = value
		}
	}
	return result
}

/** Keeps only known settings, bounded to their limits. `undefined` clears a setting. */
export function sanitizeVoicePatch(
	part: string,
	patch: Readonly<Partial<VoiceCustomization>>
): Partial<VoiceCustomization> {
	const clean: Partial<VoiceCustomization> = {}
	const bound = (key: VoiceChannelKey | VoiceParameterKey, min: number, max: number) => {
		if (!(key in patch)) {
			return
		}
		const value = patch[key]
		if (value === undefined) {
			clean[key] = undefined
		} else if (typeof value === "number" && Number.isFinite(value)) {
			clean[key] = Math.min(max, Math.max(min, value))
		}
	}
	for (const [key, { min, max }] of Object.entries(VOICE_CHANNEL_LIMITS)) {
		bound(key as VoiceChannelKey, min, max)
	}
	for (const { key, min, max } of getVoiceParameters(part)) {
		bound(key, min, max)
	}
	for (const key of ["mute", "solo"] as const) {
		if (key in patch && (patch[key] === undefined || typeof patch[key] === "boolean")) {
			clean[key] = patch[key]
		}
	}
	return clean
}

/** Seconds the part rings for at its preset's own decay. */
export function getVoiceLength(part: string, preset?: object): number {
	return ((preset ?? VOICES.get(part)?.preset) as { length?: number } | undefined)?.length ?? 0
}