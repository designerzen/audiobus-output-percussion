import { buildKitVoices, defineKit, type KitDesign } from "../kit-builder.ts"
import type { HatVoiceOptions, KickOptions, SnareOptions } from "../percussion-presets.ts"

interface LegacyVoices {
	readonly kick: Partial<KickOptions>
	readonly snare: Partial<SnareOptions>
	readonly hatClosed: Partial<HatVoiceOptions>
	readonly hatOpen: Partial<HatVoiceOptions>
}

/** The kick, snare and hats the first kits shipped with, kept so saved songs sound the same. */
const LEGACY_VOICES = {
	"808": {
		kick: {
			length: 0.85,
			decay: 0.04,
			sustain: 0.7,
			release: 0.6,
			triStart: 120,
			triEnd: 35,
			sineStart: 140,
			sineApex: 80,
			sineSustain: 55,
			sineEnd: 34
		},
		snare: {
			length: 0.35,
			bandpassStart: 1500,
			bandpassEnd: 3500,
			triStart: 200,
			triEnd: 140,
			highpassStart: 1200,
			highpassEnd: 800,
			noiseLevel: 0.62,
			bodyLevel: 0.86,
			shellLevel: 0.32,
			crackLevel: 0.76,
			drive: 2.5,
			crunchMix: 0.25,
			crunchTone: 6400
		},
		hatClosed: {
			length: 0.045,
			fundamental: 42,
			highpass: 8000,
			bandpass: 11000,
			type: "square"
		},
		hatOpen: {
			length: 0.34,
			fundamental: 42,
			highpass: 8000,
			bandpass: 11000,
			noiseGain: 0.02,
			type: "square"
		}
	},
	"909": {
		kick: {
			length: 0.32,
			attack: 0.0005,
			decay: 0.02,
			sustain: 0.85,
			release: 0.18,
			triStart: 160,
			triEnd: 55,
			sineStart: 200,
			sineApex: 120,
			sineSustain: 75,
			sineEnd: 45
		},
		snare: {
			length: 0.32,
			bandpassStart: 2000,
			bandpassEnd: 5000,
			triStart: 240,
			triEnd: 170,
			highpassStart: 2500,
			highpassEnd: 1200,
			noiseLevel: 0.66,
			bodyLevel: 0.84,
			shellLevel: 0.3,
			crackLevel: 0.96,
			drive: 3.5,
			crunchMix: 0.36,
			crunchTone: 7800
		},
		hatClosed: {
			length: 0.05,
			fundamental: 45,
			highpass: 9000,
			bandpass: 13000,
			type: "square"
		},
		hatOpen: {
			length: 0.28,
			fundamental: 45,
			highpass: 9000,
			bandpass: 13000,
			noiseGain: 0.06,
			type: "square"
		}
	},
	"707": {
		kick: {
			length: 0.24,
			decay: 0.015,
			sustain: 0.78,
			release: 0.1,
			triStart: 145,
			triEnd: 52,
			sineStart: 165,
			sineApex: 110,
			sineSustain: 72,
			sineEnd: 46
		},
		snare: {
			length: 0.28,
			bandpassStart: 1800,
			bandpassEnd: 4000,
			triStart: 215,
			triEnd: 145,
			highpassStart: 1600,
			highpassEnd: 950,
			crackLevel: 0.84,
			drive: 2.0,
			crunchMix: 0.18
		},
		hatClosed: {
			length: 0.042,
			fundamental: 44,
			highpass: 7800,
			bandpass: 10800,
			type: "square"
		},
		hatOpen: {
			length: 0.22,
			fundamental: 44,
			highpass: 7800,
			bandpass: 10800,
			noiseGain: 0.05,
			type: "triangle"
		}
	},
	linn: {
		kick: {
			length: 0.28,
			decay: 0.018,
			sustain: 0.76,
			release: 0.12,
			triStart: 130,
			triEnd: 48,
			sineStart: 150,
			sineApex: 100,
			sineSustain: 66,
			sineEnd: 44
		},
		snare: {
			length: 0.3,
			bandpassStart: 1400,
			bandpassEnd: 3400,
			triStart: 185,
			triEnd: 120,
			highpassStart: 1050,
			highpassEnd: 650,
			bodyLevel: 0.9,
			crackLevel: 0.78,
			drive: 2.2,
			crunchMix: 0.22,
			crunchTone: 5600
		},
		hatClosed: {
			length: 0.048,
			fundamental: 38,
			highpass: 6200,
			bandpass: 9000,
			lowpass: 9800,
			type: "square"
		},
		hatOpen: {
			length: 0.25,
			fundamental: 38,
			highpass: 6200,
			bandpass: 9000,
			lowpass: 10200,
			noiseGain: 0.05,
			type: "triangle"
		}
	},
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
 * One of the first kits: the design fills in every other drum, and the kick, snare and hats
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