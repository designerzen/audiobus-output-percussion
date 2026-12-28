import type { VoiceCustomization } from "./percussion-types.ts"
import { VOICING_LEVELS } from "./level-trims.ts"
import { getVoiceFamily, type VoiceFamily } from "./voice-parameters.ts"

export interface VoiceVoicingPreset {
	readonly id: string
	readonly title: string
	readonly description: string
	readonly patch: Readonly<VoiceCustomization>
}

const UNMATCHED_VOICINGS: Readonly<Record<VoiceFamily, readonly VoiceVoicingPreset[]>> =
	Object.freeze({
		kick: [
			{
				id: "deep-808",
				title: "Deep 808 Sub",
				description: "Long sine sub boom with gentle pitch drop.",
				patch: {
					sineStart: 120,
					sineEnd: 36,
					pitchDecay: 0.055,
					subGain: 1.25,
					bodyGain: 0.25,
					clickLevel: 0.06,
					clickTone: 2200,
					kickDrive: 1.35,
					sustain: 0.92,
					decay: 1.85,
					punch: 0.15
				}
			},
			{
				id: "punchy-909",
				title: "909 Club Punch",
				description: "Snappy mid-bass punch with crisp beater click.",
				patch: {
					sineStart: 215,
					sineEnd: 49,
					pitchDecay: 0.052,
					subGain: 1.0,
					bodyGain: 0.85,
					clickLevel: 0.42,
					clickTone: 3800,
					kickDrive: 1.8,
					sustain: 0.72,
					decay: 0.95,
					punch: 0.45
				}
			},
			{
				id: "acoustic-maple",
				title: "Acoustic Maple",
				description: "Natural felt-beater thump with warm wooden body.",
				patch: {
					sineStart: 128,
					sineEnd: 52,
					pitchDecay: 0.048,
					subGain: 0.82,
					bodyGain: 0.9,
					clickLevel: 0.34,
					clickTone: 2600,
					kickDrive: 1.2,
					sustain: 0.65,
					decay: 0.85,
					roomSend: 0.25
				}
			},
			{
				id: "tight-funk",
				title: "Tight Funk Pocket",
				description: "Short, dry, dead-damped studio bass drum.",
				patch: {
					sineStart: 165,
					sineEnd: 60,
					pitchDecay: 0.036,
					subGain: 0.85,
					bodyGain: 0.95,
					clickLevel: 0.38,
					clickTone: 3400,
					kickDrive: 1.4,
					sustain: 0.45,
					decay: 0.58,
					punch: 0.5
				}
			},
			{
				id: "hard-techno",
				title: "Hard Techno Drive",
				description: "Saturated warehouse kick with heavy attack and rumble.",
				patch: {
					sineStart: 240,
					sineEnd: 46,
					pitchDecay: 0.068,
					subGain: 1.2,
					bodyGain: 1.05,
					clickLevel: 0.55,
					clickTone: 4400,
					kickDrive: 3.6,
					sustain: 0.88,
					decay: 1.25,
					saturation: 0.45,
					roomSend: 0.32
				}
			},
			{
				id: "jazz-feather",
				title: "Jazz Bop Feather",
				description: "High, open resonant 18-inch bop bass drum.",
				patch: {
					sineStart: 145,
					sineEnd: 74,
					pitchDecay: 0.042,
					subGain: 0.72,
					bodyGain: 0.78,
					clickLevel: 0.16,
					clickTone: 1800,
					kickDrive: 1.0,
					sustain: 0.78,
					decay: 1.1,
					roomSend: 0.35
				}
			},
			{
				id: "metal-click",
				title: "Clicky Metal Beater",
				description: "Sharp plastic beater snap cutting through dense mixes.",
				patch: {
					sineStart: 250,
					sineEnd: 56,
					pitchDecay: 0.032,
					subGain: 0.9,
					bodyGain: 0.75,
					clickLevel: 0.95,
					clickTone: 5600,
					kickDrive: 2.1,
					sustain: 0.52,
					decay: 0.65,
					punch: 0.75
				}
			},
			{
				id: "lofi-dusty",
				title: "Lo-Fi Dusty Thump",
				description: "Warm, muffled low-end thump for boom-bap beats.",
				patch: {
					sineStart: 135,
					sineEnd: 48,
					pitchDecay: 0.05,
					subGain: 0.95,
					bodyGain: 0.72,
					clickLevel: 0.12,
					clickTone: 1500,
					kickDrive: 2.2,
					tone: -0.38,
					decay: 0.8,
					saturation: 0.35
				}
			},
			{
				id: "gabber-overdrive",
				title: "Gabber Overdrive",
				description: "Crushed, roaring distorted bass drum with long tail.",
				patch: {
					sineStart: 310,
					sineEnd: 45,
					pitchDecay: 0.095,
					subGain: 1.35,
					bodyGain: 1.2,
					clickLevel: 0.6,
					clickTone: 4800,
					kickDrive: 6.5,
					sustain: 0.95,
					decay: 1.6,
					saturation: 0.75
				}
			}
		],
		snare: [
			{
				id: "crunchy-cut",
				title: "Crunchy Mix Cutter",
				description:
					"Summed body-and-wire crunch with 3.5 kHz bite built to slice dense mixes.",
				patch: {
					triStart: 245,
					triEnd: 172,
					bodyLevel: 1.08,
					bodyLength: 0.12,
					shellLevel: 0.44,
					shellRatio: 1.66,
					crackLevel: 1.25,
					crackFrequency: 3900,
					noiseLevel: 0.92,
					bandpassStart: 2200,
					bandpassEnd: 5800,
					highpassStart: 1350,
					wireTension: 0.72,
					drive: 6.5,
					crunchMix: 0.62,
					crunchTone: 12000,
					bite: 0.78,
					punch: 0.55,
					decay: 0.88
				}
			},
			{
				id: "breakbeat-crunch",
				title: "Breakbeat Crunch",
				description:
					"Overdriven funk-break snare with gritty harmonic bark and snappy tail.",
				patch: {
					triStart: 265,
					triEnd: 188,
					bodyLevel: 1.12,
					bodyLength: 0.11,
					shellLevel: 0.62,
					shellRatio: 1.74,
					crackLevel: 1.15,
					crackFrequency: 3600,
					noiseLevel: 0.95,
					bandpassStart: 1900,
					bandpassEnd: 5200,
					wireTension: 0.68,
					drive: 8.5,
					crunchMix: 0.75,
					crunchTone: 10500,
					bite: 0.68,
					punch: 0.45,
					decay: 0.78,
					roomSend: 0.24
				}
			},
			{
				id: "crisp-studio",
				title: "Crisp Studio Brass",
				description: "Balanced crack, tight wires and clean brass shell.",
				patch: {
					triStart: 230,
					triEnd: 155,
					bodyLevel: 0.9,
					shellLevel: 0.35,
					shellRatio: 1.62,
					crackLevel: 0.9,
					noiseLevel: 0.72,
					bandpassStart: 2100,
					bandpassEnd: 5400,
					wireTension: 0.6,
					drive: 2.6,
					crunchMix: 0.28,
					bite: 0.35,
					roomSend: 0.28
				}
			},
			{
				id: "fat-ballad",
				title: "Fat 80s Ballad",
				description: "Deep low-tuned maple snare with lush room tail.",
				patch: {
					triStart: 165,
					triEnd: 108,
					bodyLevel: 1.15,
					bodyLength: 0.21,
					shellLevel: 0.38,
					shellRatio: 1.48,
					crackLevel: 0.65,
					noiseLevel: 0.85,
					bandpassStart: 1400,
					bandpassEnd: 3600,
					drive: 2.4,
					crunchMix: 0.28,
					decay: 1.4,
					roomSend: 0.62
				}
			},
			{
				id: "tight-piccolo",
				title: "Tight Piccolo Crack",
				description: "High, dry, popping funk piccolo snare.",
				patch: {
					triStart: 360,
					triEnd: 245,
					bodyLevel: 0.85,
					bodyLength: 0.085,
					shellLevel: 0.55,
					shellRatio: 1.78,
					crackLevel: 1.2,
					crackFrequency: 4600,
					noiseLevel: 0.6,
					bandpassStart: 3200,
					bandpassEnd: 7400,
					highpassStart: 1900,
					decay: 0.62,
					punch: 0.6
				}
			},
			{
				id: "snap-808",
				title: "808 Crisp Snap",
				description: "Dual-body analog snap with airy snappy noise.",
				patch: {
					triStart: 250,
					triEnd: 185,
					bodyLevel: 0.95,
					bodyLength: 0.09,
					shellLevel: 0.65,
					shellRatio: 1.82,
					crackLevel: 0.4,
					noiseLevel: 0.75,
					bandpassStart: 2800,
					bandpassEnd: 6800,
					drive: 1.3,
					crunchMix: 0.08,
					decay: 0.68
				}
			},
			{
				id: "crack-909",
				title: "909 Punchy Snare",
				description: "Punchy club snare with bright cutting snare rattle.",
				patch: {
					triStart: 270,
					triEnd: 175,
					bodyLevel: 0.98,
					shellLevel: 0.42,
					shellRatio: 1.65,
					crackLevel: 1.05,
					noiseLevel: 0.88,
					bandpassStart: 2500,
					bandpassEnd: 6400,
					drive: 3.1,
					crunchMix: 0.34,
					decay: 0.85,
					punch: 0.45
				}
			},
			{
				id: "brushy-jazz",
				title: "Brushy Jazz Snare",
				description: "Soft airy wires and woody open shell resonance.",
				patch: {
					triStart: 215,
					triEnd: 162,
					bodyLevel: 0.58,
					shellLevel: 0.48,
					shellRatio: 1.56,
					crackLevel: 0.25,
					noiseLevel: 0.82,
					bandpassStart: 2600,
					bandpassEnd: 5800,
					drive: 1.1,
					crunchMix: 0.05,
					decay: 1.2,
					punch: -0.35,
					roomSend: 0.38
				}
			},
			{
				id: "dub-ring",
				title: "Dub Ringing Rim",
				description: "High metallic overtone ring built for dub echoes.",
				patch: {
					triStart: 320,
					triEnd: 220,
					bodyLevel: 0.8,
					bodyLength: 0.24,
					shellLevel: 1.15,
					shellRatio: 1.92,
					crackLevel: 1.1,
					noiseLevel: 0.45,
					drive: 2.6,
					crunchMix: 0.3,
					decay: 1.35,
					roomSend: 0.68
				}
			},
			{
				id: "industrial-smash",
				title: "Industrial Smash",
				description: "Heavily driven metallic crunch with long explosive tail.",
				patch: {
					triStart: 190,
					triEnd: 112,
					bodyLevel: 1.15,
					shellLevel: 0.92,
					shellRatio: 2.34,
					crackLevel: 1.35,
					noiseLevel: 1.15,
					wireTension: 0.42,
					drive: 10.5,
					crunchMix: 0.92,
					crunchTone: 11800,
					bite: 0.85,
					decay: 1.5,
					saturation: 0.55,
					roomSend: 0.5
				}
			},
			{
				id: "lofi-dead",
				title: "Lo-Fi Wallet Snare",
				description: "Damped, warm, dry snare like a cloth draped over the head.",
				patch: {
					triStart: 170,
					triEnd: 120,
					bodyLevel: 0.95,
					bodyLength: 0.08,
					shellLevel: 0.12,
					crackLevel: 0.42,
					noiseLevel: 0.48,
					bandpassStart: 1100,
					bandpassEnd: 2400,
					drive: 2.5,
					crunchMix: 0.35,
					tone: -0.32,
					decay: 0.55
				}
			}
		],
		hat: [
			{
				id: "classic-808",
				title: "Classic 808 Sizzle",
				description: "Tight six-oscillator metallic tick with crisp high-pass.",
				patch: {
					fundamental: 40,
					metalSpread: 1,
					metallicGain: 0.14,
					noiseGain: 0.02,
					bandpass: 10500,
					bandpassQ: 0.8,
					highpass: 7400,
					lowpass: 13500
				}
			},
			{
				id: "crisp-909",
				title: "909 Metallic Crisp",
				description: "Bright, airy, cutting club hi-hat with noise shimmer.",
				patch: {
					fundamental: 48,
					metalSpread: 1.12,
					metallicGain: 0.16,
					noiseGain: 0.11,
					bandpass: 12600,
					bandpassQ: 0.9,
					highpass: 8400,
					lowpass: 17000
				}
			},
			{
				id: "acoustic-bronze",
				title: "Acoustic Bronze",
				description: "Warm, airy brass-and-noise blend with natural wash.",
				patch: {
					fundamental: 36,
					metalSpread: 1.24,
					metallicGain: 0.11,
					noiseGain: 0.15,
					bandpass: 8800,
					bandpassQ: 0.55,
					highpass: 5200,
					lowpass: 14500,
					roomSend: 0.22
				}
			},
			{
				id: "dark-trashy",
				title: "Dark Trashy Hat",
				description: "Low-pitched clashing partials for lo-fi and techno.",
				patch: {
					fundamental: 26,
					metalSpread: 1.48,
					metallicGain: 0.19,
					noiseGain: 0.08,
					bandpass: 6200,
					bandpassQ: 1.4,
					highpass: 3400,
					lowpass: 9600,
					saturation: 0.25
				}
			},
			{
				id: "shimmer-bell",
				title: "Bell-Like Shimmer",
				description: "Tight consonant ratios with focused upper-mid ring.",
				patch: {
					fundamental: 62,
					metalSpread: 0.78,
					metallicGain: 0.18,
					noiseGain: 0.04,
					bandpass: 11200,
					bandpassQ: 2.2,
					highpass: 6400,
					lowpass: 16500,
					decay: 1.35
				}
			},
			{
				id: "airy-brush",
				title: "Airy Swish Brush",
				description: "Soft attack with silky high-frequency air.",
				patch: {
					fundamental: 42,
					metalSpread: 1.05,
					metallicGain: 0.05,
					noiseGain: 0.22,
					attack: 0.012,
					bandpass: 9600,
					bandpassQ: 0.45,
					highpass: 4600,
					lowpass: 15500,
					decay: 1.4
				}
			}
		],
		tom: [
			{
				id: "studio-maple",
				title: "Studio Maple Tom",
				description: "Warm shell resonance with clear wooden stick attack.",
				patch: {
					pitchStartRatio: 1.45,
					pitchEndRatio: 1.0,
					pitchDecay: 0.11,
					bodyLevel: 1.05,
					shellLevel: 0.9,
					stickLevel: 0.35,
					stickTone: 2600,
					sustain: 0.65,
					roomSend: 0.3
				}
			},
			{
				id: "deep-floor",
				title: "Thunder Floor Tom",
				description: "Heavy low pitch drop with booming sustain.",
				patch: {
					pitchStartRatio: 1.65,
					pitchEndRatio: 0.78,
					pitchDecay: 0.18,
					bodyLevel: 1.3,
					shellLevel: 0.75,
					stickLevel: 0.28,
					stickTone: 1800,
					sustain: 0.85,
					decay: 1.55,
					roomSend: 0.42
				}
			},
			{
				id: "electronic-808",
				title: "Analog 808 Tom",
				description: "Clean sine-dominant analog tom with smooth sweep.",
				patch: {
					pitchStartRatio: 1.55,
					pitchEndRatio: 1.0,
					pitchDecay: 0.085,
					bodyLevel: 1.25,
					shellLevel: 0.22,
					stickLevel: 0.06,
					sustain: 0.55,
					decay: 0.9
				}
			},
			{
				id: "synth-simmons",
				title: "80s Hex-Pad Sweep",
				description: "Dramatic downward pitch dive with snappy plastic click.",
				patch: {
					pitchStartRatio: 2.35,
					pitchEndRatio: 0.9,
					pitchDecay: 0.16,
					bodyLevel: 0.95,
					shellLevel: 1.15,
					stickLevel: 0.75,
					stickTone: 4200,
					sustain: 0.48,
					decay: 0.82,
					saturation: 0.25
				}
			},
			{
				id: "jazz-singing",
				title: "Jazz Singing Tom",
				description: "High, resonant open head with minimal damping.",
				patch: {
					pitchStartRatio: 1.22,
					pitchEndRatio: 1.18,
					pitchDecay: 0.075,
					bodyLevel: 0.95,
					shellLevel: 1.1,
					stickLevel: 0.25,
					stickTone: 3200,
					sustain: 0.82,
					decay: 1.3,
					roomSend: 0.35
				}
			},
			{
				id: "concert-timpani",
				title: "Concert Timpani",
				description: "Soft felt mallet roll onset with warm kettle ring.",
				patch: {
					pitchStartRatio: 1.12,
					pitchEndRatio: 0.82,
					pitchDecay: 0.22,
					attack: 0.012,
					bodyLevel: 1.35,
					shellLevel: 0.55,
					stickLevel: 0.08,
					stickTone: 1100,
					sustain: 0.9,
					decay: 2.0,
					roomSend: 0.52
				}
			}
		],
		clap: [
			{
				id: "classic-808",
				title: "Classic 808 Clap",
				description: "Three tight hands into a crisp filtered tail.",
				patch: {
					burstSpread: 1.0,
					burstDecay: 0.011,
					burstFloor: 0.12,
					tailLevel: 0.36,
					bandpass: 1250,
					bandpassQ: 0.95,
					highpass: 620
				}
			},
			{
				id: "crowd-clap",
				title: "Wide Crowd Clap",
				description: "Looser multi-hand flam with warm studio ambience.",
				patch: {
					burstSpread: 1.9,
					burstDecay: 0.016,
					burstFloor: 0.25,
					tailLevel: 0.55,
					bandpass: 1550,
					bandpassQ: 0.7,
					highpass: 520,
					decay: 1.35,
					roomSend: 0.45
				}
			},
			{
				id: "tight-snap",
				title: "Tight Dry Snap",
				description: "Razor-sharp single slap for hip-hop and house.",
				patch: {
					burstSpread: 0.35,
					burstDecay: 0.006,
					burstFloor: 0.06,
					tailLevel: 0.14,
					bandpass: 2400,
					bandpassQ: 1.4,
					highpass: 1100,
					decay: 0.55,
					punch: 0.55
				}
			},
			{
				id: "gated-80s",
				title: "80s Arena Clap",
				description: "Big crunchy mid-range clap drenched in room splash.",
				patch: {
					burstSpread: 1.35,
					burstDecay: 0.014,
					burstFloor: 0.22,
					tailLevel: 0.68,
					bandpass: 1650,
					bandpassQ: 0.85,
					highpass: 480,
					decay: 1.6,
					saturation: 0.3,
					roomSend: 0.68
				}
			},
			{
				id: "crispy-layered",
				title: "Crispy Air Clap",
				description: "High-passed bright clap that sits cleanly above snares.",
				patch: {
					burstSpread: 0.85,
					burstDecay: 0.009,
					burstFloor: 0.15,
					tailLevel: 0.3,
					bandpass: 3400,
					bandpassQ: 1.1,
					highpass: 1600
				}
			}
		],
		hand: [
			{
				id: "warm-tumba",
				title: "Warm Tumba Conga",
				description: "Deep open palm tone with rich low skin bend.",
				patch: {
					pitchBend: 1.45,
					pitchBendTime: 0.055,
					overtoneLevel: 0.32,
					overtoneRatio: 1.52,
					noiseLevel: 0.22,
					noiseFrequency: 1800,
					decay: 1.35,
					roomSend: 0.25
				}
			},
			{
				id: "bright-quinto",
				title: "Bright Quinto Slap",
				description: "Crisp high slap with pronounced palm crack.",
				patch: {
					pitchBend: 1.75,
					pitchBendTime: 0.028,
					overtoneLevel: 0.52,
					overtoneRatio: 1.88,
					noiseLevel: 0.72,
					noiseFrequency: 4200,
					decay: 0.72,
					punch: 0.45
				}
			},
			{
				id: "djembe-bass",
				title: "Deep Djembe",
				description: "Resonant goblet bass with lively overtone shimmer.",
				patch: {
					pitchBend: 1.62,
					pitchBendTime: 0.068,
					overtoneLevel: 0.48,
					overtoneRatio: 2.15,
					noiseLevel: 0.35,
					noiseFrequency: 2400,
					decay: 1.5,
					roomSend: 0.35
				}
			},
			{
				id: "tabla-bayan",
				title: "Tabla Pitch Bend",
				description: "Expressive wrist-pressure pitch glide and harmonic overtone.",
				patch: {
					pitchBend: 2.15,
					pitchBendTime: 0.11,
					overtoneLevel: 0.62,
					overtoneRatio: 2.0,
					noiseLevel: 0.18,
					noiseFrequency: 3100,
					decay: 1.65
				}
			},
			{
				id: "dry-muted",
				title: "Dry Muted Palm",
				description: "Short percussive ghost stroke for tight grooves.",
				patch: {
					pitchBend: 1.18,
					pitchBendTime: 0.016,
					overtoneLevel: 0.18,
					noiseLevel: 0.48,
					noiseFrequency: 2600,
					decay: 0.42
				}
			}
		],
		cymbal: [
			{
				id: "bright-crash",
				title: "Bright Studio Crash",
				description: "Crisp explosive shimmer with open air tail.",
				patch: {
					sustain: 0.78,
					attack: 0.002,
					bandpass: 9200,
					bandpassQ: 0.65,
					highpass: 3800,
					lowpass: 17500,
					roomSend: 0.3
				}
			},
			{
				id: "dark-jazz",
				title: "Dark Turkish Jazz",
				description: "Complex, dry, woody bronze wash with gentle highs.",
				patch: {
					sustain: 0.65,
					attack: 0.004,
					bandpass: 5400,
					bandpassQ: 0.85,
					highpass: 2200,
					lowpass: 10500,
					decay: 1.15,
					roomSend: 0.35
				}
			},
			{
				id: "trashy-china",
				title: "Trashy China",
				description: "Aggressive mid-focused roar with fast decay.",
				patch: {
					sustain: 0.55,
					attack: 0.001,
					bandpass: 4200,
					bandpassQ: 1.8,
					highpass: 1800,
					lowpass: 12000,
					decay: 0.72,
					saturation: 0.35
				}
			},
			{
				id: "orchestral-swell",
				title: "Orchestral Swell",
				description: "Soft blooming cymbal wash for cinematic hits.",
				patch: {
					sustain: 0.9,
					attack: 0.085,
					bandpass: 7600,
					bandpassQ: 0.55,
					highpass: 2800,
					lowpass: 15500,
					decay: 1.85,
					roomSend: 0.6
				}
			}
		],
		cowbell: [
			{
				id: "classic-808",
				title: "Classic 808 Cowbell",
				description: "Iconic 800 / 540 Hz dual-square metallic knock.",
				patch: {
					startFrequency: 800,
					endFrequency: 540,
					bandpassStart: 1000,
					bandpassEnd: 680,
					bandpassQ: 2.2
				}
			},
			{
				id: "latin-mambo",
				title: "Latin Mambo Bell",
				description: "Bright, resonant, singing hand-held timbale bell.",
				patch: {
					startFrequency: 960,
					endFrequency: 640,
					bandpassStart: 1500,
					bandpassEnd: 950,
					bandpassQ: 3.4,
					decay: 1.35,
					roomSend: 0.25
				}
			},
			{
				id: "deep-chacha",
				title: "Deep Cha-Cha Bell",
				description: "Low, woody, hollow iron bell.",
				patch: {
					startFrequency: 620,
					endFrequency: 410,
					bandpassStart: 880,
					bandpassEnd: 560,
					bandpassQ: 2.8,
					decay: 1.15
				}
			},
			{
				id: "muted-rock",
				title: "Damped Rock Bell",
				description: "Dry, punchy, tape-damped cowbell for rock grooves.",
				patch: {
					startFrequency: 850,
					endFrequency: 565,
					bandpassStart: 1250,
					bandpassEnd: 780,
					bandpassQ: 1.6,
					decay: 0.55,
					saturation: 0.25
				}
			}
		],
		bell: [
			{
				id: "bright-agogo",
				title: "Bright Samba Bell",
				description: "Crisp ping with lively filter sweep.",
				patch: { bandpass: 3800, q: 6.5, filterSweep: 0.72, pitchSweep: 45, sustain: 0.75 }
			},
			{
				id: "bronze-temple",
				title: "Bronze Temple Bell",
				description: "Deep, glowing resonant metallic ring.",
				patch: {
					bandpass: 1800,
					q: 9.5,
					filterSweep: 0.58,
					pitchSweep: 22,
					sustain: 0.92,
					decay: 1.8,
					roomSend: 0.45
				}
			},
			{
				id: "dry-ride-bell",
				title: "Focused Ride Bell",
				description: "Cutting stick ping with controlled sustain.",
				patch: { bandpass: 4600, q: 4.5, filterSweep: 0.85, pitchSweep: 18, sustain: 0.55 }
			}
		],
		clack: [
			{
				id: "wood-clave",
				title: "Rosewood Clave",
				description: "Pure, resonant Latin clave knock.",
				patch: { octave: 1.35, bandpass: 2900, bandpassQ: 6.2, highpass: 900 }
			},
			{
				id: "sharp-rimshot",
				title: "Sharp Snare Rim",
				description: "Cutting stick-on-hoop crack.",
				patch: { octave: 1.2, bandpass: 3600, bandpassQ: 4.2, highpass: 1200, punch: 0.5 }
			},
			{
				id: "warm-cross-stick",
				title: "Warm Cross Stick",
				description: "Hollow maple click for ballads and reggae.",
				patch: {
					octave: 0.95,
					bandpass: 1850,
					bandpassQ: 4.8,
					highpass: 520,
					roomSend: 0.28
				}
			},
			{
				id: "hollow-block",
				title: "Hollow Temple Block",
				description: "Deep resonant wooden knock.",
				patch: { octave: 0.72, bandpass: 1250, bandpassQ: 7.5, highpass: 340, decay: 1.3 }
			}
		],
		shaker: [
			{
				id: "fine-cabasa",
				title: "Fine Steel Cabasa",
				description: "Silky, dense high-frequency bead shimmer.",
				patch: {
					fineLevel: 1.25,
					coarseLevel: 0.45,
					bodyLevel: 0.2,
					bandpass: 7800,
					seedFrequency: 4600,
					panWidth: 0.45
				}
			},
			{
				id: "coarse-maraca",
				title: "Coarse Seed Maraca",
				description: "Chunky distinct seeds inside a resonant gourd.",
				patch: {
					fineLevel: 0.65,
					coarseLevel: 1.2,
					bodyLevel: 0.65,
					bandpass: 5200,
					seedFrequency: 2800,
					bodyFrequency: 980,
					panWidth: 0.55
				}
			},
			{
				id: "wide-shaker",
				title: "Wide Stereo Egg",
				description: "Tight quick egg shaker alternating wide left and right.",
				patch: {
					fineLevel: 1.1,
					coarseLevel: 0.8,
					bodyLevel: 0.35,
					bandpass: 6800,
					panWidth: 0.9,
					decay: 0.75
				}
			}
		],
		electronic: [
			{
				id: "laser-zap",
				title: "Arcade Laser Zap",
				description: "Fast downward sci-fi pitch dive.",
				patch: {
					startFrequency: 2400,
					endFrequency: 90,
					overtoneRatio: 2.1,
					overtoneLevel: 0.45,
					noiseLevel: 0.15
				}
			},
			{
				id: "fm-clang",
				title: "Metallic FM Clang",
				description: "Inharmonic ratio strike for industrial percussion.",
				patch: {
					startFrequency: 680,
					endFrequency: 310,
					overtoneRatio: 3.74,
					overtoneLevel: 0.9,
					noiseLevel: 0.35,
					saturation: 0.4
				}
			},
			{
				id: "sub-drop",
				title: "Sub Bass Drop",
				description: "Heavy low electronic boom for transitions.",
				patch: {
					startFrequency: 140,
					endFrequency: 32,
					overtoneRatio: 1.5,
					overtoneLevel: 0.2,
					noiseLevel: 0.05,
					decay: 2.2
				}
			}
		],
		triangle: [
			{
				id: "concert-bright",
				title: "Concert Steel",
				description: "Clear orchestral steel ring with natural shimmer.",
				patch: { frequency: 3400, sustain: 0.82, reverb: 0.35, modeVariation: 12 }
			},
			{
				id: "ethereal-shimmer",
				title: "Shimmering Hall",
				description: "Detuned partials blooming into a bright room.",
				patch: {
					frequency: 4200,
					sustain: 0.94,
					reverb: 0.75,
					modeVariation: 36,
					decay: 1.65
				}
			},
			{
				id: "muted-tick",
				title: "Muted Finger Triangle",
				description: "Short dry percussive accent for Latin and pop.",
				patch: { frequency: 3800, sustain: 0.25, reverb: 0.08, decay: 0.35 }
			}
		],
		chime: [
			{
				id: "cascade",
				title: "Wind Chime Cascade",
				description: "Sweeping staggered shimmer across ascending bars.",
				patch: { frequency: 1400, stagger: 0.045, pitchVariation: 18, decay: 1.4 }
			},
			{
				id: "tight-tree",
				title: "Tight Bell Tree",
				description: "Quick crisp metallic flourish.",
				patch: { frequency: 2100, stagger: 0.018, pitchVariation: 8, decay: 0.85 }
			},
			{
				id: "dream-drift",
				title: "Dreamy Detuned Chimes",
				description: "Wide organic pitch drift and lush tail.",
				patch: {
					frequency: 980,
					stagger: 0.07,
					pitchVariation: 58,
					decay: 1.9,
					roomSend: 0.55
				}
			}
		],
		jingle: [
			{
				id: "crisp-tamb",
				title: "Crisp Brass Tambourine",
				description: "Bright cutting jingles with tight rattle.",
				patch: {
					noiseLevel: 0.45,
					attack: 0.002,
					bandpass: 8200,
					bandpassQ: 1.2,
					highpass: 3800
				}
			},
			{
				id: "warm-sleigh",
				title: "Warm Sleigh Jingle",
				description: "Softer onset and full metallic wash.",
				patch: {
					noiseLevel: 0.68,
					attack: 0.014,
					bandpass: 5800,
					bandpassQ: 0.8,
					highpass: 2400,
					decay: 1.4
				}
			}
		],
		friction: [
			{
				id: "high-cuica",
				title: "High Samba Cuica",
				description: "Expressive upward bamboo-stick squeak.",
				patch: {
					startFrequency: 310,
					endFrequency: 640,
					overtoneLevel: 0.5,
					noiseLevel: 0.25,
					noiseFrequency: 2400
				}
			},
			{
				id: "low-cuica",
				title: "Low Cuica Growl",
				description: "Deep vocal downward groan.",
				patch: {
					startFrequency: 340,
					endFrequency: 175,
					overtoneLevel: 0.65,
					noiseLevel: 0.35,
					noiseFrequency: 1400
				}
			}
		],
		scrape: [
			{
				id: "fast-guiro",
				title: "Fast Crisp Guiro",
				description: "Rapid bright gourd scrape.",
				patch: {
					strokes: 18,
					spacing: 0.012,
					bodyLevel: 0.35,
					bandpass: 3400,
					bandpassQ: 2.2
				}
			},
			{
				id: "slow-ratchet",
				title: "Slow Woody Ratchet",
				description: "Wide distinct teeth with resonant wood body.",
				patch: {
					strokes: 10,
					spacing: 0.032,
					bodyLevel: 0.6,
					bodyFrequency: 620,
					bandpass: 2100,
					bandpassQ: 3.4
				}
			}
		],
		whistle: [
			{
				id: "samba-referee",
				title: "Samba Apito",
				description: "Classic piercing trill with lively pea beating.",
				patch: {
					startFrequency: 2650,
					endFrequency: 2820,
					secondRatio: 1.032,
					breathLevel: 0.22,
					breathFrequency: 5400
				}
			},
			{
				id: "soft-bird",
				title: "Airy Bird Whistle",
				description: "Gentle rising breathy flute chirp.",
				patch: {
					startFrequency: 1850,
					endFrequency: 2450,
					secondRatio: 1.008,
					breathLevel: 0.48,
					breathFrequency: 4200,
					decay: 1.35
				}
			}
		]
	})

/** Curated per-family voicings users can audition and layer onto any kit, matched for loudness. */
export const VOICE_VOICINGS = Object.freeze(
	Object.fromEntries(
		Object.entries(UNMATCHED_VOICINGS).map(([family, voicings]) => [
			family,
			voicings.map((voicing) => ({
				...voicing,
				patch: { ...voicing.patch, level: VOICING_LEVELS[`${family}/${voicing.id}`] ?? 1 }
			}))
		])
	)
) as unknown as Readonly<Record<VoiceFamily, readonly VoiceVoicingPreset[]>>

export function getVoiceVoicings(part: string): readonly VoiceVoicingPreset[] {
	const family = getVoiceFamily(part)
	return family ? VOICE_VOICINGS[family] : []
}