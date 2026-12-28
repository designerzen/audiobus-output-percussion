import type { DrumCompressorSettings } from "./drum-compressor.ts"
import type { DrumKitPresetId } from "./drum-kits.ts"
import type { PercussionPanningPresetId } from "./percussion-stereo.ts"
import type { PercussionTuningSettings } from "./percussion-tuning.ts"

export interface AudioClockTick {
	step: number
	bpm: number
	triggerAt: number
	stepDuration: number
}

/** Velocity is normalised to 0–1 at the IO boundary. */
export interface PercussionHit {
	part: string
	velocity: number
	triggerAt: number
	open?: boolean
	lengthScale?: number
	tuningNote?: number
}

export interface IPercussionOutput {
	trigger(hit: Readonly<PercussionHit>): void
	allNotesOff(): void
}

/** Shared stereo room ambience bus settings. */
export interface PercussionRoomSettings {
	/** Global kit room ambience send (0–1, default 0). */
	kitSend: number
	/** Room decay time RT60 in seconds (0.15–3.5, default 0.42). */
	size: number
	/** Room brightness (-1 dark to +1 bright, default 0.2). */
	tone: number
	/** Pre-delay before reflections in seconds (0–0.08, default 0.012). */
	preDelay: number
}

/** Master drum bus EQ, analog saturation and lo-fi converter character. */
export interface MasterToneSettings {
	/** Low-shelf punch at 90 Hz in dB (-12 to +12, default 0). */
	lowGain: number
	/** Mid-band presence/scoop at 1.2 kHz in dB (-12 to +12, default 0). */
	midGain: number
	/** High-shelf air at 8 kHz in dB (-12 to +12, default 0). */
	highGain: number
	/** Master bus analog warmth / saturation drive (0–1, default 0). */
	busDrive: number
	/** Lo-fi converter bit depth override (4–16; 16 leaves the kit clean). */
	bitDepth: number
	/** Master output lowpass bandwidth in Hz (2000–20000; 20000 is wide open). */
	bandwidth: number
}

/** Synthesis settings a voice can override; `voice-parameters.ts` lists which family uses which. */
export type VoiceParameterKey =
	| "attack"
	| "bandpass"
	| "bandpassEnd"
	| "bandpassQ"
	| "bandpassStart"
	| "bite"
	| "bodyFrequency"
	| "bodyGain"
	| "bodyLength"
	| "bodyLengthRatio"
	| "bodyLevel"
	| "bodyPitchDecay"
	| "breathFrequency"
	| "breathLevel"
	| "burstDecay"
	| "burstFloor"
	| "burstSpread"
	| "clickLevel"
	| "clickTone"
	| "coarseLevel"
	| "crackFrequency"
	| "crackLevel"
	| "crunchMix"
	| "crunchTone"
	| "drive"
	| "endFrequency"
	| "filterSweep"
	| "fineLevel"
	| "frequency"
	| "fundamental"
	| "highpass"
	| "highpassStart"
	| "kickDrive"
	| "lowpass"
	| "metalSpread"
	| "metallicGain"
	| "modeVariation"
	| "noiseFrequency"
	| "noiseGain"
	| "noiseLevel"
	| "octave"
	| "overtoneLevel"
	| "overtoneRatio"
	| "panWidth"
	| "pitchBend"
	| "pitchBendTime"
	| "pitchDecay"
	| "pitchEndRatio"
	| "pitchStartRatio"
	| "pitchSweep"
	| "pitchVariation"
	| "q"
	| "reverb"
	| "secondRatio"
	| "seedFrequency"
	| "shellLevel"
	| "shellRatio"
	| "sineEnd"
	| "sineStart"
	| "spacing"
	| "stagger"
	| "startFrequency"
	| "stickLevel"
	| "stickTone"
	| "strokes"
	| "subGain"
	| "sustain"
	| "tailLevel"
	| "triEnd"
	| "triStart"
	| "wireTension"

/** Real-time per-drum sound customization overrides. */
export interface VoiceCustomization extends Partial<Record<VoiceParameterKey, number>> {
	/** Output gain multiplier (0–2, default 1). */
	level?: number
	/** Gain a voicing carries so it plays as loud as the others (default 1). Has no control of its own. */
	trim?: number
	/** Pitch offset in semitones (-24 to +24, default 0). */
	tuning?: number
	/** Fine pitch detune in cents (-100 to +100, default 0). */
	fineTuning?: number
	/** Decay / length multiplier (0.15–3, default 1). */
	decay?: number
	/** Channel filter: -1 closes a low-pass, +1 closes a high-pass, 0 leaves the sound alone. */
	tone?: number
	/** Stereo pan override (-1 left to +1 right; undefined uses kit panning preset). */
	pan?: number
	/** Per-voice analog soft-clipping saturation (0–1, default 0). */
	saturation?: number
	/** Per-voice send to the shared stereo room ambience bus (0–1; undefined follows kit/snare default). */
	roomSend?: number
	/** Transient punch shaping (-1 softer attack to +1 snappier transient, default 0). */
	punch?: number
	/** Velocity sensitivity (0 fixed level to 1 full dynamic range, default 1). */
	velocitySensitivity?: number
	/** Mute this individual drum voice. */
	mute?: boolean
	/** Solo this individual drum voice. */
	solo?: boolean
}

export interface PercussionKitSnapshot {
	version: 1
	kitPreset: DrumKitPresetId
	panningPreset: PercussionPanningPresetId
	stereoEnabled: boolean
	snareReverb: number
	compressor: DrumCompressorSettings
	tuningSettings?: PercussionTuningSettings
	room?: PercussionRoomSettings
	masterTone?: MasterToneSettings
	voices: Record<string, VoiceCustomization>
}

export type DrumCoreLane = "kick" | "snare" | "hat" | "clap"
export type DrumSubdivisionStyle = "auto" | "triplet" | "sextuplet" | "rapid"

export interface DrumGrooveTiming {
	style: DrumSubdivisionStyle
	every?: number
	phase?: number
}

export interface DrumGroovePerformance {
	velocityFloor: number
	energyVelocity: number
	tensionVelocity: number
}

export type DrumGroove = Record<DrumCoreLane, readonly number[]> & {
	[lane: string]:
		| readonly number[]
		| readonly string[]
		| readonly [number, number]
		| DrumGrooveTiming
		| DrumGroovePerformance
		| Record<string, unknown>
		| string
		| number
		| undefined
	performance?: DrumGroovePerformance
	timing?: DrumGrooveTiming
	stepsPerBar?: number
	meter?: readonly [number, number]
	groups?: readonly number[]
	feel?: string
	feelOptions?: Record<string, unknown>
	protectedLanes?: readonly string[]
}

export interface DrumParts {
	[lane: string]: number | boolean | Record<string, number> | undefined
	kick: number
	snare: number
	hat: number
	clap: number
	hatOpen: boolean
	offsets?: Record<string, number>
	expressiveOffsets?: Record<string, number>
	laneDelays?: Readonly<Record<string, number>>
	quarterDuration?: number
	feelAmount?: number
	swingOffset?: number
}