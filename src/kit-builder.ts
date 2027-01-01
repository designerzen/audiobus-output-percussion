import type { KitCharacter } from "./kit-character.ts"
import { getMeasuredVoices } from "./kits/measured.ts"
import {
	CLACK_PRESETS,
	CLAP_PRESETS,
	COWBELL_PRESETS,
	COWBELL_VOICE,
	ELECTRONIC_PERCUSSION_PRESETS,
	HAND_DRUM_PRESETS,
	HIHAT_PRESETS,
	JINGLE_PRESETS,
	SHAKER_PRESETS,
	TOM_PRESETS,
	type HatVoiceOptions,
	type KickOptions,
	type SnareOptions
} from "./percussion-presets.ts"
import { getVoiceParameters } from "./voice-parameters.ts"

/** Settings a kit changes, by drum. Anything left out keeps the drum's own preset. */
export type KitVoices = Readonly<Record<string, object>>

export interface KickDesign {
	/** Pitch it settles on. */
	hz: number
	/** How many times higher it starts. */
	punch: number
	/** Seconds the pitch takes to fall. */
	sweep: number
	length: number
	/** Level of the triangle strike on top. */
	click?: number
	sub?: number
	/** Level held through the ring. */
	hold?: number
	wave?: OscillatorType
}

export interface SnareDesign {
	/** Pitch the shell settles on. */
	hz: number
	/** Centre of the wires. */
	tone: number
	/** Seconds the wires ring. */
	length: number
	/** How many times higher the shell starts. */
	drop?: number
	body?: number
	bodyLength?: number
	wires?: number
	crack?: number
	/** Level and pitch ratio of the second shell mode. */
	ring?: number
	ratio?: number
	drive?: number
	crunch?: number
	wave?: OscillatorType
	level?: number
}

export interface HatDesign {
	/** Centre of the sizzle. */
	bright: number
	/** Seconds the closed and open hats last. */
	closed: number
	open: number
	/** Pitch of the oscillator cluster. */
	hz?: number
	/** Level of the oscillator cluster, and of the noise with it. */
	metal?: number
	air?: number
	cluster?: keyof typeof HAT_CLUSTERS
}

/** Every value multiplies the drum's own preset unless it says otherwise. */
export interface TomDesign {
	tune?: number
	length?: number
	/** Extra pitch at the strike. */
	punch?: number
	/** Seconds the pitch takes to fall. */
	sweep?: number
	/** Level of the triangle and sine layers. */
	shell?: number
	body?: number
	/** Level held through the ring, 0 to 1. */
	hold?: number
}

export interface ClapDesign {
	/** Centre of the noise. */
	tone: number
	length: number
	/** Gaps between the hands; 0 is a single burst. */
	spread?: number
	/** Level of the room after the hands. */
	tail?: number
	focus?: number
	level?: number
}

export interface StickDesign {
	tune?: number
	/** Filter position. */
	tone?: number
	length?: number
	level?: number
}

export interface CowbellDesign {
	/** Higher of the two square waves. */
	hz: number
	/** The lower one, as a share of the higher. */
	ratio?: number
	length?: number
	level?: number
}

export interface CymbalDesign {
	tune?: number
	bright?: number
	length?: number
	/** Level of the noise in the crashes. */
	wash?: number
	wave?: OscillatorType
}

export interface HandDesign {
	tune?: number
	length?: number
	/** Pitch at the strike, as a ratio of the ring. */
	bend?: number
	slap?: number
}

export interface ShakerDesign {
	bright?: number
	length?: number
	level?: number
}

export interface ZapDesign {
	tune?: number
	length?: number
	/** How far the pitch falls. */
	sweep?: number
	wave?: OscillatorType
}

export interface KitDesign {
	kick: KickDesign
	snare: SnareDesign
	hats: HatDesign
	toms?: TomDesign
	clap?: ClapDesign
	/** Rim shot, cross stick, claves, woodblocks and castanets. */
	sticks?: StickDesign
	/** Also sets the pitch of the agogos and ride bell. */
	cowbell?: CowbellDesign
	cymbals?: CymbalDesign
	/** Congas, bongos, timbales and surdos. */
	hands?: HandDesign
	/** Shakers and tambourine. */
	shakers?: ShakerDesign
	zaps?: ZapDesign
	character?: KitCharacter
}

/** Oscillator ratios behind a hi-hat. */
const HAT_CLUSTERS = {
	classic: [2, 3, 4.16, 5.43, 6.79, 8.21],
	/** Wide and clashing. */
	clang: [2.1, 3.7, 4.4, 6.1, 7.3, 9.9],
	/** Thin and high. */
	tin: [3, 3.6, 5.2, 7.9, 10.3, 12.1],
	/** Close to a chord. */
	bell: [2, 4, 5.33, 8, 10.67, 12]
} as const

const STICK_GAIN = 1
const TOMS = ["tomFloorLow", "tomFloorHigh", "tomLow", "tomMid", "tomMidHigh", "tomHigh"]
const SKINS = ["timbaleLow", "timbaleHigh", "surdoMute", "surdoOpen"]

/** Keeps every setting inside the range its slider can show. */
function bounded<T extends object>(part: string, voice: T): T {
	const result = voice as Record<string, unknown>
	for (const { key, min, max } of getVoiceParameters(part)) {
		const value = result[key]
		if (typeof value === "number") {
			result[key] = Math.min(max, Math.max(min, value))
		}
	}
	return voice
}

const boundedAll = (voices: KitVoices): KitVoices =>
	Object.fromEntries(
		Object.entries(voices).map(([part, voice]) => [part, bounded(part, { ...voice })])
	)

function buildKick(design: KickDesign): Partial<KickOptions> {
	const { hz, punch, sweep, length, click = 0.6, sub = 0.9, hold = 0.82, wave = "sine" } = design
	return {
		length,
		attack: 0.001,
		decay: Math.min(0.03, sweep * 0.35),
		sustain: hold,
		release: length * 0.55,
		pitchDecay: sweep,
		bodyGain: click,
		subGain: sub,
		subType: wave,
		triStart: hz * punch,
		triEnd: hz * 1.1,
		sineStart: hz * punch,
		sineApex: hz * punch ** 0.8,
		sineSustain: hz * punch ** 0.4,
		sineEnd: hz
	}
}

function buildSnare(design: SnareDesign): Partial<SnareOptions> {
	const { hz, tone, length, drop = 1.5, body = 0.82, bodyLength = 0.13 } = design
	const { wires = 0.58, crack = 0.72, ring = 0.28, ratio = 1.58, drive = 1.8 } = design
	const { crunch = 0.14, wave = "triangle", level = 1 } = design
	return {
		length,
		bandpassStart: tone * 0.62,
		bandpassEnd: tone * 1.55,
		highpassStart: tone * 0.42,
		highpassEnd: tone * 0.26,
		triStart: hz * drop,
		triEnd: hz,
		decay: length * 0.24,
		noiseLevel: wires,
		bodyLevel: body,
		bodyLength,
		bodyPitchDecay: bodyLength * 0.7,
		shellLevel: ring,
		shellRatio: ratio,
		shellLength: bodyLength * 0.62,
		crackLevel: crack,
		crackFrequency: Math.min(9000, tone * 1.15),
		crackEnd: tone * 0.68,
		drive,
		crunchMix: crunch,
		crunchTone: Math.min(14000, tone * 2.6),
		outputGain: 0.68 * level,
		type: wave
	}
}

function buildHat(design: HatDesign, length: number, open: number): Partial<HatVoiceOptions> {
	const { bright, hz = 40, metal = 0.12, air = 0, cluster = "classic" } = design
	return {
		length,
		fundamental: hz,
		ratios: [...HAT_CLUSTERS[cluster]],
		bandpass: bright,
		highpass: bright * 0.7,
		lowpass: bright * 1.15,
		...(open > 0 ? { lowpassEnd: bright * 0.82 } : {}),
		decay: length * (0.16 + open * 0.06),
		release: length * 0.25,
		metallicGain: metal,
		noiseGain: air,
		noiseHighpass: bright * 0.45,
		noiseLowpass: Math.min(18000, bright * 1.25),
		type: "square"
	}
}

/** Works out every drum a machine's design changes. */
export function buildKitVoices(design: KitDesign): KitVoices {
	const { kick, snare, hats, toms, clap, sticks, cowbell, cymbals, hands, shakers, zaps } = design
	const voices: Record<string, object> = {}
	const add = (part: string, voice: object) => {
		voices[part] = bounded(part, voice)
	}

	add("kick", buildKick(kick))
	add(
		"kickAcoustic",
		buildKick({
			...kick,
			hz: kick.hz * 0.88,
			punch: 1 + (kick.punch - 1) * 0.8,
			length: kick.length * 1.2,
			click: (kick.click ?? 0.6) * 0.85
		})
	)
	add("snare", buildSnare(snare))
	add(
		"snareElectric",
		buildSnare({
			...snare,
			hz: snare.hz * 1.22,
			tone: snare.tone * 1.3,
			length: snare.length * 0.78,
			crack: (snare.crack ?? 0.72) * 1.2,
			drive: (snare.drive ?? 1.8) * 1.4
		})
	)
	add("hatClosed", buildHat(hats, hats.closed, 0))
	add("hatOpen", buildHat(hats, hats.open, 1))
	add("hatPedal", buildHat({ ...hats, bright: hats.bright * 0.9 }, hats.closed * 1.5, 0))

	if (toms) {
		const { tune = 1, length = 1, punch = 1, sweep = 0.16, shell = 1, body = 1, hold } = toms
		for (const part of TOMS) {
			const base = TOM_PRESETS[part]
			add(part, {
				length: base.length * length,
				release: base.release * length,
				pitchDecay: sweep,
				pitchStartRatio: tune * punch,
				pitchEndRatio: tune,
				shellLevel: shell,
				bodyLevel: body,
				sustain: hold ?? base.sustain
			})
		}
	}
	if (clap) {
		const { tone, length, spread = 1, tail = 0.32, focus = 0.8, level = 1 } = clap
		const shared = { bandpassQ: focus, noiseLevel: 0.72 * level, burstSpread: spread }
		add("clap", { ...shared, bandpass: tone, highpass: tone * 0.5, length, tailLevel: tail })
		add("fingerSnap", {
			...shared,
			bandpass: tone * 1.5,
			highpass: tone * 0.75,
			burstSpread: spread * 0.4,
			length: Math.min(CLAP_PRESETS.fingerSnap.length, length * 0.5)
		})
	}
	if (sticks) {
		const { tune = 1, tone = 1, length = 1, level = 1 } = sticks
		for (const [part, base] of Object.entries(CLACK_PRESETS)) {
			add(part, {
				octave: base.octave * tune,
				bandpass: base.bandpass * tone,
				// Below the strike, so the wood is heard and not just its fizz.
				highpass: base.bandpass * tone * 0.3,
				length: base.length * length,
				outputGain: STICK_GAIN * level
			})
		}
	}
	if (cowbell) {
		const { hz, ratio = 0.675, length = 0.4, level = 1 } = cowbell
		add("cowbell", {
			startFrequency: hz,
			endFrequency: hz * ratio,
			bandpassStart: hz * 1.25,
			bandpassEnd: hz * 0.85,
			length,
			outputGain: COWBELL_VOICE.outputGain * level
		})
		const tune = Math.min(1.5, Math.max(0.7, hz / COWBELL_VOICE.startFrequency))
		for (const [part, base] of Object.entries(COWBELL_PRESETS)) {
			add(part, { fundamental: tune, bandpass: base.bandpass * tune })
		}
	}
	if (cymbals) {
		const { tune = 1, bright = 1, length = 1, wash = 1, wave } = cymbals
		for (const [part, base] of Object.entries(HIHAT_PRESETS)) {
			add(part, {
				fundamental: base.fundamental * tune,
				bandpass: base.bandpass * bright,
				highpass: base.highpass * bright,
				lowpass: base.lowpass * bright,
				length: base.length * length,
				release: base.release * length,
				noiseGain: base.noiseGain * wash,
				...(wave ? { type: wave } : {})
			})
		}
	}
	if (hands) {
		const { tune = 1, length = 1, bend, slap = 1 } = hands
		for (const [part, base] of Object.entries(HAND_DRUM_PRESETS)) {
			add(part, {
				frequency: base.frequency * tune,
				length: base.length * length,
				pitchBend: bend ?? base.pitchBend,
				noiseLevel: base.noiseLevel * slap
			})
		}
		for (const part of SKINS) {
			const base = TOM_PRESETS[part]
			add(part, {
				length: base.length * length,
				release: base.release * length,
				pitchStartRatio: tune,
				pitchEndRatio: tune
			})
		}
	}
	if (shakers) {
		const { bright = 1, length = 1, level = 1 } = shakers
		for (const [part, base] of Object.entries(SHAKER_PRESETS)) {
			add(part, {
				bandpass: base.bandpass * bright,
				highpass: base.highpass * bright,
				seedFrequency: base.seedFrequency * bright,
				length: base.length * length,
				outputGain: base.outputGain * level
			})
		}
		const base = JINGLE_PRESETS.tambourine
		add("tambourine", {
			frequencies: base.frequencies.map((frequency) => frequency * bright),
			bandpass: base.bandpass * bright,
			length: base.length * length,
			outputGain: base.outputGain * level
		})
	}
	if (zaps) {
		const { tune = 1, length = 1, sweep = 1, wave } = zaps
		for (const [part, base] of Object.entries(ELECTRONIC_PERCUSSION_PRESETS)) {
			add(part, {
				startFrequency: base.startFrequency * tune * sweep,
				endFrequency: base.endFrequency * tune,
				length: base.length * length,
				...(wave ? { waveform: wave } : {})
			})
		}
	}
	return voices
}

export interface DrumKitDefinition<Id extends string = string> {
	readonly id: Id
	readonly title: string
	/** Who made the machine, or the group a house kit belongs to. */
	readonly maker: string
	/** What it sounds like, in a few words. */
	readonly description: string
	readonly character?: Readonly<KitCharacter>
	readonly voices: KitVoices
}

/**
 * A kit whose drums are only worked out once somebody plays it. Drums measured from the real
 * machine replace the ones its design describes.
 */
export function defineKit<const Id extends string>(
	id: Id,
	maker: string,
	title: string,
	description: string,
	design: KitDesign | (() => KitVoices),
	character = typeof design === "function" ? undefined : design.character
): DrumKitDefinition<Id> {
	let voices: KitVoices | undefined
	return Object.freeze({
		id,
		maker,
		title,
		description,
		...(character ? { character: Object.freeze(character) } : {}),
		get voices() {
			return (voices ??= Object.freeze({
				...(typeof design === "function" ? design() : buildKitVoices(design)),
				...boundedAll(getMeasuredVoices(id))
			}))
		}
	})
}