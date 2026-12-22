import type { DrumCompressorSettings } from "./drum-compressor.ts"
import type { DrumKitPresetId } from "./percussion-presets.ts"
import type { PercussionPanningPresetId } from "./percussion-stereo.ts"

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

/** Synthesis settings a voice can override; `voice-parameters.ts` lists which family uses which. */
export type VoiceParameterKey =
	| "attack"
	| "bandpass"
	| "bandpassEnd"
	| "bandpassQ"
	| "bandpassStart"
	| "bodyFrequency"
	| "bodyGain"
	| "bodyLevel"
	| "breathFrequency"
	| "breathLevel"
	| "burstDecay"
	| "burstFloor"
	| "burstSpread"
	| "coarseLevel"
	| "crackLevel"
	| "crunchMix"
	| "drive"
	| "endFrequency"
	| "filterSweep"
	| "fineLevel"
	| "frequency"
	| "fundamental"
	| "highpass"
	| "lowpass"
	| "metallicGain"
	| "modeVariation"
	| "noiseFrequency"
	| "noiseGain"
	| "noiseLevel"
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
	| "sineEnd"
	| "sineStart"
	| "spacing"
	| "stagger"
	| "startFrequency"
	| "strokes"
	| "subGain"
	| "sustain"
	| "tailLevel"
	| "triEnd"
	| "triStart"

/** Real-time per-drum sound customization overrides. */
export interface VoiceCustomization extends Partial<Record<VoiceParameterKey, number>> {
	/** Output gain multiplier (0–2, default 1). */
	level?: number
	/** Pitch offset in semitones (-24 to +24, default 0). */
	tuning?: number
	/** Decay / length multiplier (0.15–3, default 1). */
	decay?: number
	/** Channel filter: -1 closes a low-pass, +1 closes a high-pass, 0 leaves the sound alone. */
	tone?: number
	/** Stereo pan override (-1 left to +1 right; undefined uses kit panning preset). */
	pan?: number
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