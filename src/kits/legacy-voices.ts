import { buildKitVoices, defineKit, type KitDesign } from "../kit-builder.ts"
import type { HatVoiceOptions, KickOptions, SnareOptions } from "../percussion-presets.ts"

interface LegacyVoices {
	readonly kick: Partial<KickOptions>
	readonly snare: Partial<SnareOptions>
	readonly hatClosed: Partial<HatVoiceOptions>
	readonly hatOpen: Partial<HatVoiceOptions>
}

/** The kick, snare and hats the first house kits shipped with, kept so saved songs sound the same. */
const LEGACY_VOICES = {
	acoustic: {
		kick: {
			length: 0.44,
			decay: 0.022,
			sustain: 0.8,
			release: 0.2,
			triStart: 96,
			triEnd: 38,
			sineStart: 122,
			sineApex: 108,
			sineSustain: 72,
			sineEnd: 42
		},
		snare: {
			length: 0.38,
			bandpassStart: 1550,
			bandpassEnd: 3800,
			triStart: 190,
			triEnd: 122,
			highpassStart: 1100,
			highpassEnd: 680,
			shellLevel: 0.36,
			crackLevel: 0.68,
			drive: 1.4,
			crunchMix: 0.08
		},
		hatClosed: {
			length: 0.055,
			fundamental: 39,
			highpass: 6600,
			bandpass: 9600,
			lowpass: 11000,
			type: "square"
		},
		hatOpen: {
			length: 0.3,
			fundamental: 39,
			highpass: 6600,
			bandpass: 9600,
			lowpass: 11800,
			noiseGain: 0.07,
			type: "triangle"
		}
	},
	lofi: {
		kick: {
			length: 0.26,
			decay: 0.02,
			sustain: 0.72,
			release: 0.11,
			triStart: 105,
			triEnd: 42,
			sineStart: 128,
			sineApex: 94,
			sineSustain: 62,
			sineEnd: 40
		},
		snare: {
			length: 0.25,
			bandpassStart: 1200,
			bandpassEnd: 2800,
			triStart: 175,
			triEnd: 115,
			highpassStart: 900,
			highpassEnd: 580,
			crackLevel: 0.56,
			drive: 3.2,
			crunchMix: 0.42,
			crunchTone: 4200
		},
		hatClosed: {
			length: 0.04,
			fundamental: 36,
			highpass: 4800,
			bandpass: 7200,
			lowpass: 7800,
			type: "square"
		},
		hatOpen: {
			length: 0.18,
			fundamental: 36,
			highpass: 4800,
			bandpass: 7200,
			lowpass: 8200,
			noiseGain: 0.04,
			type: "triangle"
		}
	}
} satisfies Readonly<Record<string, LegacyVoices>>

/**
 * One of the first house kits: the design fills in every other drum, and the kick, snare and hats
 * stay as they were. No bus character, since those kits never had one.
 */
export function legacyKit<const Id extends keyof typeof LEGACY_VOICES & string>(
	id: Id,
	maker: string,
	title: string,
	description: string,
	design: Omit<KitDesign, "character">
) {
	return defineKit(id, maker, title, description, () => ({
		...buildKitVoices(design),
		...LEGACY_VOICES[id]
	}))
}