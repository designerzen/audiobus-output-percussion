import { PercussionRecipes, type EnvelopeScheduler } from "./percussion-recipes.ts"
import { getSharedNoiseBuffer } from "./percussion-buffers.ts"
import {
	DEFAULT_DRUM_KIT_PRESET,
	getDrumKitPreset,
	HAT_VOICE_PRESETS,
	KICK_PRESETS,
	SNARE_PRESETS,
	type DrumKitPresetId,
	type HatVoiceOptions,
	type KickOptions,
	type SnareOptions
} from "./percussion-presets.ts"
import {
	createPercussionDynamics,
	createSnareSaturationCurve,
	getVelocityTone,
	resolvePercussionPitchEnvelope,
	schedulePercussionPitchEnvelope,
	type PercussionDynamics
} from "./percussion-dynamics.ts"
import {
	DEFAULT_PERCUSSION_PANNING_PRESET,
	getPanGroupForPart,
	getPercussionStereoPositions,
	type PercussionPanningPresetId
} from "./percussion-stereo.ts"
import { GENERAL_MIDI_PERCUSSION_NOTES } from "./percussion-note-map.ts"
import type {
	IPercussionOutput,
	PercussionHit,
	PercussionKitSnapshot,
	VoiceCustomization
} from "./percussion-types.ts"
import { DEFAULT_DRUM_COMPRESSOR_SETTINGS, type DrumCompressorSettings } from "./drum-compressor.ts"
import { generateRoomImpulse } from "./room-impulse.ts"

const FLOOR = 0.0001
const CHOKE_RELEASE = 0.006
const VOICE_STEAL_RELEASE = 0.005
const MAX_VOICES_PER_PART = 6
const positive = (value: number) => Math.max(FLOOR, value)
const noteNumberToFrequency = (note: number): number => 440 * 2 ** ((note - 69) / 12)
const clamp = (value: number, min: number, max: number): number =>
	Math.min(max, Math.max(min, value))

interface PercussionVoice {
	sources: AudioScheduledSourceNode[]
	envelope: GainNode
	nodes: AudioNode[]
	part: string
	startAt: number
	stopAt: number
	remaining: number
	disposed: boolean
}

interface SnareReverbBus {
	input: GainNode
	send: GainNode
	nodes: AudioNode[]
}

interface SnareSaturationBus {
	input: GainNode
	drive: GainNode
	tone: BiquadFilterNode
	wet: GainNode
	dry: GainNode
	nodes: AudioNode[]
}

/** Small native Web Audio kit with PhotoSYNTH voice engines, shared effect buses, and per-voice customization. */
export class PercussionSynth implements IPercussionOutput {
	readonly output: GainNode
	private readonly input: GainNode
	private readonly compressor: DynamicsCompressorNode
	private readonly makeup: GainNode
	private readonly dry: GainNode
	private readonly wet: GainNode
	private readonly noise: AudioBuffer
	private readonly voices = new Set<PercussionVoice>()
	private readonly recipes: PercussionRecipes
	private readonly dynamics = new Map<string, PercussionDynamics>()
	private readonly panners = new Map<string, StereoPannerNode>()
	private readonly customVoices = new Map<string, VoiceCustomization>()
	private snareSaturation?: SnareSaturationBus
	private snareReverb?: SnareReverbBus
	private snareReverbAmount = 0
	private stereoEnabled = true
	private panningPreset: PercussionPanningPresetId = DEFAULT_PERCUSSION_PANNING_PRESET
	private kitPreset: DrumKitPresetId = DEFAULT_DRUM_KIT_PRESET
	private compressorSettings: DrumCompressorSettings = { ...DEFAULT_DRUM_COMPRESSOR_SETTINGS }
	private resolvedKick: KickOptions = KICK_PRESETS.kick
	private resolvedSnare: SnareOptions = SNARE_PRESETS.snare
	private resolvedHatClosed: HatVoiceOptions = HAT_VOICE_PRESETS.hatClosed
	private resolvedHatOpen: HatVoiceOptions = HAT_VOICE_PRESETS.hatOpen

	constructor(
		private readonly context: AudioContext,
		destination: AudioNode = context.destination
	) {
		this.output = context.createGain()
		this.output.gain.value = 0.55
		this.output.connect(destination)
		this.input = context.createGain()
		this.compressor = context.createDynamicsCompressor()
		this.makeup = context.createGain()
		this.dry = context.createGain()
		this.wet = context.createGain()
		this.input.connect(this.dry)
		this.dry.connect(this.output)
		this.input.connect(this.compressor)
		this.compressor.connect(this.makeup)
		this.makeup.connect(this.wet)
		this.wet.connect(this.output)
		this.dry.gain.value = 0
		this.wet.gain.value = 1
		this.setCompressor(DEFAULT_DRUM_COMPRESSOR_SETTINGS)
		this.noise = getSharedNoiseBuffer(context)
		this.recipes = new PercussionRecipes(
			context,
			this.noise,
			(source, nodes, part, at, length, envelope) => {
				this.voiceGroup([source], nodes, part, at, 1, length, envelope)
			},
			this.input
		)
		if (typeof context.createStereoPanner === "function") {
			const positions = getPercussionStereoPositions(
				this.panningPreset,
				{ snare: 0, tom: 0 },
				this.stereoEnabled
			)
			for (const [group, position] of Object.entries(positions)) {
				const panner = context.createStereoPanner()
				panner.pan.setValueAtTime(position, context.currentTime)
				panner.connect(this.input)
				this.panners.set(group, panner)
			}
		}
		this.createSnareSaturationBus()
	}

	setVolume(volume: number): void {
		this.output.gain.setTargetAtTime(volume, this.context.currentTime, 0.01)
	}

	setCompressor(settings: Readonly<DrumCompressorSettings>): void {
		this.compressorSettings = { ...settings }
		const now = this.context.currentTime
		for (const [parameter, value] of [
			[this.compressor.threshold, settings.compressorThreshold],
			[this.compressor.ratio, settings.compressorRatio],
			[this.compressor.knee, settings.compressorKnee],
			[this.compressor.attack, settings.compressorAttack],
			[this.compressor.release, settings.compressorRelease]
		] as const) {
			parameter.setTargetAtTime(value, now, 0.01)
		}
		this.makeup.gain.setTargetAtTime(10 ** (settings.compressorMakeupGain / 20), now, 0.01)
		this.dry.gain.setTargetAtTime(settings.compressorEnabled ? 0 : 1, now, 0.01)
		this.wet.gain.setTargetAtTime(settings.compressorEnabled ? 1 : 0, now, 0.01)
	}

	getCompressor(): DrumCompressorSettings {
		return { ...this.compressorSettings }
	}

	setKitPreset(presetId: DrumKitPresetId): void {
		const preset = getDrumKitPreset(presetId)
		this.kitPreset = preset.id
		this.resolvedKick = { ...KICK_PRESETS.kick, ...preset.kick }
		this.resolvedSnare = { ...SNARE_PRESETS.snare, ...preset.snare }
		this.resolvedHatClosed = { ...HAT_VOICE_PRESETS.hatClosed, ...preset.hatClosed }
		this.resolvedHatOpen = { ...HAT_VOICE_PRESETS.hatOpen, ...preset.hatOpen }
	}

	getKitPreset(): DrumKitPresetId {
		return this.kitPreset
	}

	setPanningPreset(presetId: PercussionPanningPresetId): void {
		this.panningPreset = presetId
		this.applyPanning()
	}

	getPanningPreset(): PercussionPanningPresetId {
		return this.panningPreset
	}

	setStereoEnabled(enabled: boolean): void {
		this.stereoEnabled = Boolean(enabled)
		this.applyPanning()
	}

	setSnareReverb(amount: number): void {
		const clamped = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0
		this.snareReverbAmount = clamped
		if (clamped > 0 && !this.snareReverb) {
			this.createSnareReverbBus()
		}
		if (this.snareReverb) {
			this.snareReverb.send.gain.setTargetAtTime(clamped, this.context.currentTime, 0.01)
		}
	}

	getSnareReverb(): number {
		return this.snareReverbAmount
	}

	/** Customize any individual drum voice in real time. */
	setVoiceCustomization(part: string, patch: Partial<VoiceCustomization>): void {
		const current = this.customVoices.get(part) ?? {}
		const next: VoiceCustomization = { ...current }
		const setBounded = (
			key: keyof VoiceCustomization,
			value: unknown,
			min: number,
			max: number
		) => {
			if (typeof value === "number" && Number.isFinite(value)) {
				;(next as Record<string, number>)[key] = clamp(value, min, max)
			}
		}
		setBounded("level", patch.level, 0, 2)
		setBounded("tuning", patch.tuning, -24, 24)
		setBounded("decay", patch.decay, 0.15, 3)
		if (patch.pan === undefined && "pan" in patch) {
			delete next.pan
		} else {
			setBounded("pan", patch.pan, -1, 1)
		}
		if (typeof patch.mute === "boolean") {
			next.mute = patch.mute
		}
		if (typeof patch.solo === "boolean") {
			next.solo = patch.solo
		}
		// Kick overrides
		setBounded("sineStart", patch.sineStart, 40, 400)
		setBounded("sineEnd", patch.sineEnd, 20, 120)
		setBounded("pitchDecay", patch.pitchDecay, 0.01, 0.4)
		setBounded("bodyGain", patch.bodyGain, 0, 1.5)
		setBounded("subGain", patch.subGain, 0, 1.5)
		// Snare overrides
		setBounded("triStart", patch.triStart, 80, 500)
		setBounded("triEnd", patch.triEnd, 50, 350)
		setBounded("bodyLevel", patch.bodyLevel, 0, 1.5)
		setBounded("noiseLevel", patch.noiseLevel, 0, 1.5)
		setBounded("shellLevel", patch.shellLevel, 0, 1.5)
		setBounded("crackLevel", patch.crackLevel, 0, 1.5)
		setBounded("bandpassStart", patch.bandpassStart, 400, 8000)
		setBounded("bandpassEnd", patch.bandpassEnd, 800, 12000)
		setBounded("drive", patch.drive, 1, 8)
		setBounded("crunchMix", patch.crunchMix, 0, 1)
		// Hi-hat overrides
		setBounded("fundamental", patch.fundamental, 20, 120)
		setBounded("bandpass", patch.bandpass, 2000, 18000)
		setBounded("highpass", patch.highpass, 1000, 14000)
		setBounded("lowpass", patch.lowpass, 3000, 20000)
		setBounded("metallicGain", patch.metallicGain, 0, 0.5)
		setBounded("noiseGain", patch.noiseGain, 0, 0.3)

		this.customVoices.set(part, next)
		this.applyPanning()
	}

	getVoiceCustomization(part: string): VoiceCustomization {
		return { ...(this.customVoices.get(part) ?? {}) }
	}

	getAllVoiceCustomizations(): Record<string, VoiceCustomization> {
		const result: Record<string, VoiceCustomization> = {}
		for (const [part, custom] of this.customVoices) {
			if (Object.keys(custom).length > 0) {
				result[part] = { ...custom }
			}
		}
		return result
	}

	resetVoiceCustomization(part?: string): void {
		if (part) {
			this.customVoices.delete(part)
		} else {
			this.customVoices.clear()
		}
		this.applyPanning()
	}

	exportPreset(): PercussionKitSnapshot {
		return {
			version: 1,
			kitPreset: this.kitPreset,
			panningPreset: this.panningPreset,
			stereoEnabled: this.stereoEnabled,
			snareReverb: this.snareReverbAmount,
			compressor: this.getCompressor(),
			voices: this.getAllVoiceCustomizations()
		}
	}

	importPreset(snapshot: Partial<PercussionKitSnapshot>): void {
		if (snapshot.kitPreset) {
			this.setKitPreset(snapshot.kitPreset)
		}
		if (snapshot.panningPreset) {
			this.setPanningPreset(snapshot.panningPreset)
		}
		if (typeof snapshot.stereoEnabled === "boolean") {
			this.setStereoEnabled(snapshot.stereoEnabled)
		}
		if (typeof snapshot.snareReverb === "number") {
			this.setSnareReverb(snapshot.snareReverb)
		}
		if (snapshot.compressor) {
			this.setCompressor({ ...this.compressorSettings, ...snapshot.compressor })
		}
		if (snapshot.voices && typeof snapshot.voices === "object") {
			this.customVoices.clear()
			for (const [part, custom] of Object.entries(snapshot.voices)) {
				if (custom && typeof custom === "object") {
					this.setVoiceCustomization(part, custom)
				}
			}
		}
	}

	private hasAnySolo(): boolean {
		for (const custom of this.customVoices.values()) {
			if (custom.solo) {
				return true
			}
		}
		return false
	}

	private applyPanning(): void {
		const positions = getPercussionStereoPositions(
			this.panningPreset,
			{ snare: 0, tom: 0 },
			this.stereoEnabled
		)
		const now = this.context.currentTime
		for (const [group, panner] of this.panners) {
			const override = this.customVoices.get(group)?.pan
			const pan = !this.stereoEnabled
				? 0
				: override !== undefined
					? override
					: (positions[group] ?? 0)
			panner.pan.setValueAtTime(pan, now)
		}
	}

	private createSnareSaturationBus(): void {
		if (
			typeof this.context.createWaveShaper !== "function" ||
			typeof this.context.createBiquadFilter !== "function"
		) {
			return
		}
		const target = this.panners.get("snare") ?? this.input
		const input = this.context.createGain()
		const dry = this.context.createGain()
		const drive = this.context.createGain()
		const shaper = this.context.createWaveShaper()
		shaper.curve = createSnareSaturationCurve()
		shaper.oversample = "2x"
		const tone = this.context.createBiquadFilter()
		tone.type = "lowpass"
		tone.frequency.value = Math.min(this.context.sampleRate * 0.45, 7200)
		const wet = this.context.createGain()
		input.connect(dry)
		dry.connect(target)
		input.connect(drive)
		drive.connect(shaper)
		shaper.connect(tone)
		tone.connect(wet)
		wet.connect(target)
		this.snareSaturation = {
			input,
			drive,
			tone,
			wet,
			dry,
			nodes: [input, dry, drive, shaper, tone, wet]
		}
	}

	private createSnareReverbBus(): void {
		if (
			typeof this.context.createConvolver !== "function" ||
			typeof this.context.createDelay !== "function" ||
			typeof this.context.createBiquadFilter !== "function"
		) {
			return
		}
		const input = this.context.createGain()
		const send = this.context.createGain()
		const preDelay = this.context.createDelay(0.1)
		const convolver = this.context.createConvolver()
		const lowCut = this.context.createBiquadFilter()
		const wetLevel = this.context.createGain()
		send.gain.value = this.snareReverbAmount
		preDelay.delayTime.value = 0.012
		convolver.buffer = generateRoomImpulse(this.context, {
			length: 0.42,
			tone: 0.2,
			preDelay: 0
		})
		lowCut.type = "highpass"
		lowCut.frequency.value = 260
		if (lowCut.Q) {
			lowCut.Q.value = 0.5
		}
		wetLevel.gain.value = 0.68
		input.connect(this.input)
		input.connect(send)
		send.connect(preDelay)
		preDelay.connect(convolver)
		convolver.connect(lowCut)
		lowCut.connect(wetLevel)
		wetLevel.connect(this.input)
		this.snareReverb = {
			input,
			send,
			nodes: [input, send, preDelay, convolver, lowCut, wetLevel]
		}
		const snarePanner = this.panners.get("snare")
		if (snarePanner) {
			snarePanner.disconnect()
			snarePanner.connect(input)
		} else if (this.snareSaturation) {
			this.snareSaturation.dry.disconnect()
			this.snareSaturation.dry.connect(input)
			this.snareSaturation.wet.disconnect()
			this.snareSaturation.wet.connect(input)
		}
	}

	private destinationFor(part: string): AudioNode {
		const group = getPanGroupForPart(part)
		if (group) {
			const panner = this.panners.get(group)
			if (panner) {
				return panner
			}
		}
		return (part === "snare" || part === "snareElectric") && this.snareReverb
			? this.snareReverb.input
			: this.input
	}

	private strikeDynamics(part: string, velocity: number, at: number) {
		let tracker = this.dynamics.get(part)
		if (!tracker) {
			tracker = createPercussionDynamics()
			this.dynamics.set(part, tracker)
		}
		return tracker({ velocity }, at)
	}

	private enforceVoiceCap(part: string, at: number): void {
		let count = 0
		let oldest: PercussionVoice | undefined
		for (const voice of this.voices) {
			if (voice.part === part && voice.stopAt > at) {
				count++
				if (!oldest || voice.startAt < oldest.startAt) {
					oldest = voice
				}
			}
		}
		if (count >= MAX_VOICES_PER_PART && oldest) {
			this.fadeAndStopVoice(oldest, at, VOICE_STEAL_RELEASE)
		}
	}

	private fadeAndStopVoice(voice: PercussionVoice, at: number, release: number): void {
		const stopAt = Math.min(voice.stopAt, at + release)
		const gain = voice.envelope.gain
		if (typeof gain.cancelScheduledValues === "function") {
			gain.cancelScheduledValues(at)
		}
		gain.exponentialRampToValueAtTime(FLOOR, stopAt)
		for (const source of voice.sources) {
			source.stop(at)
		}
		voice.stopAt = at
	}

	trigger(hit: Readonly<PercussionHit>): void {
		if (!Number.isFinite(hit.velocity) || hit.velocity <= 0) {
			return
		}
		const part = hit.part === "hat" ? (hit.open ? "hatOpen" : "hatClosed") : hit.part
		const note = GENERAL_MIDI_PERCUSSION_NOTES[part]
		if (note === undefined) {
			return
		}
		const custom = this.customVoices.get(part)
		if (custom?.mute || (this.hasAnySolo() && !custom?.solo)) {
			return
		}
		const at = Math.max(this.context.currentTime, hit.triggerAt)
		const velocity = Math.min(1.5, Math.min(1, hit.velocity) * (custom?.level ?? 1))
		if (velocity <= 0) {
			return
		}
		const baseScale = Number.isFinite(hit.lengthScale) ? Math.max(0.001, hit.lengthScale!) : 1
		const scale = baseScale * (custom?.decay ?? 1)
		const basePitch =
			hit.tuningNote === undefined ? 1 : noteNumberToFrequency(hit.tuningNote) / 42
		const pitchScale = basePitch * 2 ** ((custom?.tuning ?? 0) / 12)

		if (part === "hatClosed" || part === "hatPedal") {
			this.chokePart("hatOpen", at)
		}
		this.enforceVoiceCap(part, at)

		if (part === "kick" || part === "kickAcoustic") {
			const base = part === "kick" ? this.resolvedKick : KICK_PRESETS.kickAcoustic
			const preset: KickOptions = custom
				? {
						...base,
						sineStart: custom.sineStart ?? base.sineStart,
						sineEnd: custom.sineEnd ?? base.sineEnd,
						pitchDecay: custom.pitchDecay ?? base.pitchDecay,
						bodyGain: custom.bodyGain ?? base.bodyGain,
						subGain: custom.subGain ?? base.subGain
					}
				: base
			this.triggerKick(part, preset, at, velocity, scale, pitchScale)
			return
		}
		if (part === "snare" || part === "snareElectric") {
			const base = part === "snare" ? this.resolvedSnare : SNARE_PRESETS.snareElectric
			const preset: SnareOptions = custom
				? {
						...base,
						triStart: custom.triStart ?? base.triStart,
						triEnd: custom.triEnd ?? base.triEnd,
						bodyLevel: custom.bodyLevel ?? base.bodyLevel,
						noiseLevel: custom.noiseLevel ?? base.noiseLevel,
						shellLevel: custom.shellLevel ?? base.shellLevel,
						crackLevel: custom.crackLevel ?? base.crackLevel,
						bandpassStart: custom.bandpassStart ?? base.bandpassStart,
						bandpassEnd: custom.bandpassEnd ?? base.bandpassEnd,
						drive: custom.drive ?? base.drive,
						crunchMix: custom.crunchMix ?? base.crunchMix
					}
				: base
			this.triggerSnare(part, preset, at, velocity, scale, pitchScale)
			return
		}
		if (part === "hatClosed" || part === "hatOpen" || part === "hatPedal") {
			const base =
				part === "hatClosed"
					? this.resolvedHatClosed
					: part === "hatOpen"
						? this.resolvedHatOpen
						: HAT_VOICE_PRESETS.hatPedal
			const preset: HatVoiceOptions = custom
				? {
						...base,
						fundamental: custom.fundamental ?? base.fundamental,
						bandpass: custom.bandpass ?? base.bandpass,
						highpass: custom.highpass ?? base.highpass,
						lowpass: custom.lowpass ?? base.lowpass,
						metallicGain: custom.metallicGain ?? base.metallicGain,
						noiseGain: custom.noiseGain ?? base.noiseGain
					}
				: base
			this.triggerHat(part, preset, at, velocity, scale, pitchScale)
			return
		}
		if (note === 56) {
			this.triggerCowbell(part, at, velocity, scale, pitchScale)
			return
		}
		this.recipes.trigger(part, at, velocity, scale, pitchScale)
	}

	private chokePart(part: string, at: number): void {
		for (const voice of this.voices) {
			if (voice.part === part && voice.startAt <= at && voice.stopAt > at) {
				this.fadeAndStopVoice(voice, at, CHOKE_RELEASE)
			}
		}
	}

	private triggerKick(
		part: string,
		preset: KickOptions,
		at: number,
		velocity: number,
		scale: number,
		pitchScale: number
	): void {
		const dynamics = this.strikeDynamics(part, velocity, at)
		const length = Math.max(0.02, preset.length * scale)
		const endAt = at + length
		const attackEndAt = at + Math.min(length, Math.max(0.0005, preset.attack * scale))
		const decayEndAt =
			attackEndAt + Math.min(endAt - attackEndAt, Math.max(0.001, preset.decay * scale))
		const releaseStartAt = Math.max(decayEndAt, endAt - Math.max(0.001, preset.release * scale))
		const pitch = resolvePercussionPitchEnvelope(
			{
				pitchDecay: preset.pitchDecay * scale,
				pitchStartRatio: preset.pitchStartRatio,
				pitchEndRatio: preset.pitchEndRatio
			},
			at,
			endAt
		)
		pitch.startRatio *= getVelocityTone(velocity, 0.3) * dynamics.pitchAttack

		const sub = this.context.createOscillator()
		sub.type = preset.subType
		schedulePercussionPitchEnvelope(
			sub.frequency,
			{
				start: preset.sineStart * pitchScale,
				apex: preset.sineApex * pitchScale,
				sustain: preset.sineSustain * pitchScale,
				end: preset.sineEnd * pitchScale
			},
			{ ...pitch, startAt: at, attack: preset.attack * scale, decay: preset.decay * scale }
		)
		const subPeak = positive(velocity * preset.subGain)
		const subSustain = positive(subPeak * preset.sustain)
		this.voiceGroup([sub], [], part, at, subPeak, length, (gain) => {
			gain.setValueAtTime(0, at)
			gain.linearRampToValueAtTime(subPeak, attackEndAt)
			gain.exponentialRampToValueAtTime(subSustain, decayEndAt)
			gain.setValueAtTime(subSustain, releaseStartAt)
			gain.exponentialRampToValueAtTime(FLOOR, endAt)
		})

		const bodyLength = Math.max(
			0.015,
			Math.min(length, length * preset.bodyLengthRatio * dynamics.bodyDecay)
		)
		const bodyEndAt = at + bodyLength
		const bodyAttackEndAt = Math.min(bodyEndAt, attackEndAt)
		const bodyDecayEndAt = Math.min(
			bodyEndAt,
			bodyAttackEndAt + Math.max(0.001, (bodyEndAt - bodyAttackEndAt) * 0.35)
		)
		const bodyPeak = positive(
			velocity * preset.bodyGain * getVelocityTone(velocity) * dynamics.attackGain
		)
		const bodySustain = positive(
			velocity * preset.sustain * preset.bodyGain * preset.bodySustain * dynamics.bodyGain
		)
		const body = this.context.createOscillator()
		body.type = preset.bodyType
		schedulePercussionPitchEnvelope(
			body.frequency,
			{
				start: preset.triStart * pitchScale,
				end: preset.triEnd * pitchScale
			},
			{ ...pitch, startAt: at, endAt: Math.min(pitch.endAt, bodyEndAt) }
		)
		this.voiceGroup([body], [], part, at, bodyPeak, bodyLength, (gain) => {
			gain.setValueAtTime(FLOOR, at)
			gain.exponentialRampToValueAtTime(bodyPeak, bodyAttackEndAt)
			gain.exponentialRampToValueAtTime(bodySustain, bodyDecayEndAt)
			gain.exponentialRampToValueAtTime(FLOOR, bodyEndAt)
		})
	}

	private triggerSnare(
		part: string,
		preset: SnareOptions,
		at: number,
		velocity: number,
		scale: number,
		pitchScale: number
	): void {
		const dynamics = this.strikeDynamics(part, velocity, at)
		const brightness = getVelocityTone(velocity) * dynamics.brightness
		const nyquist = this.context.sampleRate * 0.45
		const safeHz = (hz: number) => Math.min(nyquist, Math.max(20, hz))
		const attack = Math.min(0.001, Math.max(0.0004, preset.attack * 0.35))
		const wireLength = Math.max(0.02, preset.length * scale * dynamics.wireDecay)
		const endAt = at + wireLength
		const trim = preset.outputGain

		let wireDestination = this.destinationFor(part)
		if (this.snareSaturation) {
			const mix = Math.min(1, Math.max(0, preset.crunchMix))
			this.snareSaturation.dry.gain.setValueAtTime(1 - mix, at)
			this.snareSaturation.wet.gain.setValueAtTime(mix, at)
			this.snareSaturation.drive.gain.setValueAtTime(Math.max(1, preset.drive), at)
			this.snareSaturation.tone.frequency.setValueAtTime(safeHz(preset.crunchTone), at)
			wireDestination = this.snareSaturation.input
		}

		const wireSource = this.context.createBufferSource()
		wireSource.buffer = this.noise
		const bandpass = this.context.createBiquadFilter()
		bandpass.type = "bandpass"
		const bpStart = safeHz(preset.bandpassStart * brightness * pitchScale)
		const bpEnd = safeHz(preset.bandpassEnd * brightness * pitchScale)
		const geometricMean = Math.sqrt(bpStart * bpEnd)
		if (bandpass.Q) {
			bandpass.Q.setValueAtTime(
				geometricMean / Math.max(1, Math.abs(preset.bandpassEnd - preset.bandpassStart)),
				at
			)
		}
		bandpass.frequency.setValueAtTime(bpStart, at)
		bandpass.frequency.exponentialRampToValueAtTime(
			safeHz(geometricMean),
			Math.min(endAt, at + preset.attack * scale)
		)
		bandpass.frequency.linearRampToValueAtTime(bpEnd, endAt)
		const highpass = this.context.createBiquadFilter()
		highpass.type = "highpass"
		highpass.frequency.setValueAtTime(
			safeHz(preset.highpassStart * brightness * pitchScale),
			at
		)
		highpass.frequency.linearRampToValueAtTime(
			safeHz(preset.highpassEnd * brightness * pitchScale),
			endAt
		)
		wireSource.connect(bandpass)
		bandpass.connect(highpass)
		const wirePeak = positive(velocity * preset.noiseLevel * dynamics.wireGain * trim)
		this.voiceGroup(
			[wireSource],
			[bandpass, highpass],
			part,
			at,
			wirePeak,
			wireLength,
			(gain) => {
				gain.setValueAtTime(FLOOR, at)
				gain.linearRampToValueAtTime(wirePeak, Math.min(endAt, at + attack))
				gain.exponentialRampToValueAtTime(FLOOR, endAt)
			},
			wireDestination
		)

		const crackLength = Math.max(0.015, preset.crackLength * scale * dynamics.attackDecay)
		const crackEndAt = at + crackLength
		const crackSource = this.context.createBufferSource()
		crackSource.buffer = this.noise
		const crackFilter = this.context.createBiquadFilter()
		crackFilter.type = "bandpass"
		if (crackFilter.Q) {
			crackFilter.Q.setValueAtTime(preset.crackQ, at)
		}
		crackFilter.frequency.setValueAtTime(
			safeHz(preset.crackFrequency * brightness * pitchScale),
			at
		)
		crackFilter.frequency.exponentialRampToValueAtTime(
			safeHz(preset.crackEnd * brightness * pitchScale),
			crackEndAt
		)
		crackSource.connect(crackFilter)
		const crackPeak = positive(
			velocity *
				preset.crackLevel *
				getVelocityTone(velocity) ** 2 *
				dynamics.attackGain *
				trim
		)
		this.voiceGroup([crackSource], [crackFilter], part, at, crackPeak, crackLength, (gain) => {
			gain.setValueAtTime(FLOOR, at)
			gain.linearRampToValueAtTime(crackPeak, Math.min(crackEndAt, at + attack))
			gain.exponentialRampToValueAtTime(FLOOR, crackEndAt)
		})

		const pitchResponse = 0.94 + Math.min(1.25, velocity) * 0.1
		const bodyLength = Math.max(0.02, preset.bodyLength * scale * dynamics.bodyDecay)
		const bodyEndAt = at + bodyLength
		const bodyOsc = this.context.createOscillator()
		bodyOsc.type = preset.type
		bodyOsc.frequency.setValueAtTime(
			safeHz(preset.triStart * pitchResponse * dynamics.pitchAttack * pitchScale),
			at
		)
		bodyOsc.frequency.exponentialRampToValueAtTime(
			safeHz(preset.triEnd * pitchResponse * pitchScale),
			Math.min(bodyEndAt, at + preset.bodyPitchDecay * scale)
		)
		const bodyPeak = positive(velocity * preset.bodyLevel * dynamics.bodyGain * trim)
		this.voiceGroup([bodyOsc], [], part, at, bodyPeak, bodyLength, (gain) => {
			gain.setValueAtTime(FLOOR, at)
			gain.linearRampToValueAtTime(bodyPeak, Math.min(bodyEndAt, at + attack))
			gain.exponentialRampToValueAtTime(FLOOR, bodyEndAt)
		})

		const shellLength = Math.max(0.02, preset.shellLength * scale * dynamics.ringDecay)
		const shellEndAt = at + shellLength
		const shellOsc = this.context.createOscillator()
		shellOsc.type = preset.shellType
		shellOsc.frequency.setValueAtTime(
			safeHz(
				preset.triStart *
					preset.shellRatio *
					pitchResponse *
					dynamics.pitchAttack *
					pitchScale
			),
			at
		)
		shellOsc.frequency.exponentialRampToValueAtTime(
			safeHz(preset.triEnd * preset.shellRatio * pitchResponse * pitchScale),
			shellEndAt
		)
		const shellPeak = positive(velocity * preset.shellLevel * dynamics.ringGain * trim)
		this.voiceGroup([shellOsc], [], part, at, shellPeak, shellLength, (gain) => {
			gain.setValueAtTime(FLOOR, at)
			gain.linearRampToValueAtTime(shellPeak, Math.min(shellEndAt, at + attack))
			gain.exponentialRampToValueAtTime(FLOOR, shellEndAt)
		})
	}

	private triggerHat(
		part: string,
		preset: HatVoiceOptions,
		at: number,
		velocity: number,
		scale: number,
		pitchScale: number
	): void {
		const brightness = getVelocityTone(velocity)
		const nyquist = this.context.sampleRate * 0.45
		const safeHz = (hz: number) => Math.min(nyquist, Math.max(20, hz * brightness))
		const duration = Math.max(0.015, preset.length * scale)
		const endAt = at + duration
		const attackAt = Math.min(endAt, at + Math.max(0.0005, preset.attack * scale))
		const decayAt = Math.min(endAt, attackAt + Math.max(0.001, preset.decay * scale))
		const releaseAt = Math.max(decayAt, endAt - Math.max(0.001, preset.release * scale))
		const peak = positive(velocity * preset.metallicGain)
		const sustain = positive(peak * preset.sustain)

		const bandpass = this.context.createBiquadFilter()
		bandpass.type = "bandpass"
		bandpass.frequency.value = safeHz(preset.bandpass)
		if (bandpass.Q) {
			bandpass.Q.value = preset.bandpassQ
		}
		const highpass = this.context.createBiquadFilter()
		highpass.type = "highpass"
		highpass.frequency.value = safeHz(preset.highpass)
		const lowpass = this.context.createBiquadFilter()
		lowpass.type = "lowpass"
		lowpass.frequency.setValueAtTime(safeHz(preset.lowpass), at)
		if (lowpass.Q) {
			lowpass.Q.value = 0.45
		}
		if (preset.lowpassEnd) {
			lowpass.frequency.exponentialRampToValueAtTime(safeHz(preset.lowpassEnd), endAt)
		}
		bandpass.connect(highpass)
		highpass.connect(lowpass)

		const oscillators: OscillatorNode[] = []
		for (const ratio of preset.ratios) {
			const source = this.context.createOscillator()
			source.type = preset.type
			source.frequency.setValueAtTime(preset.fundamental * ratio * pitchScale, at)
			source.connect(bandpass)
			oscillators.push(source)
		}

		this.voiceGroup(
			oscillators,
			[bandpass, highpass, lowpass],
			part,
			at,
			peak,
			duration,
			(gain) => {
				gain.setValueAtTime(FLOOR, at)
				gain.exponentialRampToValueAtTime(peak, attackAt)
				gain.linearRampToValueAtTime(sustain, decayAt)
				gain.linearRampToValueAtTime(sustain, releaseAt)
				gain.linearRampToValueAtTime(FLOOR, endAt)
			}
		)

		if (preset.noiseGain && preset.noiseGain > 0) {
			const noiseSource = this.context.createBufferSource()
			noiseSource.buffer = this.noise
			const noiseHp = this.context.createBiquadFilter()
			noiseHp.type = "highpass"
			noiseHp.frequency.value = safeHz(preset.noiseHighpass ?? 4200)
			const noiseLp = this.context.createBiquadFilter()
			noiseLp.type = "lowpass"
			noiseLp.frequency.value = safeHz(preset.noiseLowpass ?? 11500)
			noiseSource.connect(noiseHp)
			noiseHp.connect(noiseLp)
			const noisePeak = positive(velocity * preset.noiseGain)
			this.voiceGroup(
				[noiseSource],
				[noiseHp, noiseLp],
				part,
				at,
				noisePeak,
				duration,
				(gain) => {
					gain.setValueAtTime(FLOOR, at)
					gain.linearRampToValueAtTime(noisePeak, attackAt)
					gain.exponentialRampToValueAtTime(FLOOR, endAt)
				}
			)
		}
	}

	private triggerCowbell(
		part: string,
		at: number,
		velocity: number,
		scale: number,
		pitchScale: number
	): void {
		const duration = Math.max(0.02, 0.4 * scale)
		const nyquist = this.context.sampleRate * 0.45
		const bandpass = this.context.createBiquadFilter()
		bandpass.type = "bandpass"
		bandpass.frequency.setValueAtTime(Math.min(1000, nyquist), at)
		bandpass.frequency.exponentialRampToValueAtTime(
			Math.min(680, nyquist),
			at + Math.min(duration, 0.2 * scale)
		)
		const oscillators = [800 * pitchScale, 540 * pitchScale].map((frequency) => {
			const source = this.context.createOscillator()
			source.type = "square"
			source.frequency.setValueAtTime(frequency, at)
			source.connect(bandpass)
			return source
		})
		this.voiceGroup(oscillators, [bandpass], part, at, velocity * 0.2, duration)
	}

	private voiceGroup(
		sources: AudioScheduledSourceNode[],
		nodes: AudioNode[],
		part: string,
		at: number,
		velocity: number,
		length: number,
		scheduleEnvelope?: EnvelopeScheduler,
		destination: AudioNode = this.destinationFor(part)
	): void {
		const duration = Math.max(0.015, length)
		const envelope = this.context.createGain()
		if (scheduleEnvelope) {
			scheduleEnvelope(envelope.gain)
		} else {
			envelope.gain.setValueAtTime(0, at)
			envelope.gain.linearRampToValueAtTime(velocity, at + 0.002)
			envelope.gain.exponentialRampToValueAtTime(FLOOR, at + duration)
		}
		const customPan = this.customVoices.get(part)?.pan
		const extraNodes: AudioNode[] = []
		let outputNode: AudioNode = envelope
		if (
			customPan !== undefined &&
			this.stereoEnabled &&
			!getPanGroupForPart(part) &&
			typeof this.context.createStereoPanner === "function"
		) {
			const panner = this.context.createStereoPanner()
			panner.pan.setValueAtTime(customPan, at)
			envelope.connect(panner)
			outputNode = panner
			extraNodes.push(panner)
		}
		if (nodes.length > 0) {
			nodes.at(-1)!.connect(envelope)
		} else {
			for (const source of sources) {
				source.connect(envelope)
			}
		}
		outputNode.connect(destination)
		const voice: PercussionVoice = {
			sources,
			envelope,
			nodes: [...nodes, envelope, ...extraNodes],
			part,
			startAt: at,
			stopAt: at + duration + 0.01,
			remaining: sources.length,
			disposed: false
		}
		this.voices.add(voice)
		const releaseNode = (source: AudioScheduledSourceNode) => {
			if (voice.disposed) {
				return
			}
			source.disconnect()
			voice.remaining--
			if (voice.remaining <= 0) {
				voice.disposed = true
				this.voices.delete(voice)
				for (const node of voice.nodes) {
					node.disconnect()
				}
			}
		}
		for (const source of sources) {
			source.onended = () => releaseNode(source)
			source.start(at)
			source.stop(at + duration + 0.01)
		}
	}

	allNotesOff(): void {
		this.recipes.reset()
		for (const tracker of this.dynamics.values()) {
			tracker.reset()
		}
		for (const voice of this.voices) {
			voice.disposed = true
			for (const source of voice.sources) {
				source.stop()
				source.disconnect()
			}
			for (const node of voice.nodes) {
				node.disconnect()
			}
		}
		this.voices.clear()
	}

	destroy(): void {
		this.allNotesOff()
		this.recipes.destroy()
		if (this.snareSaturation) {
			for (const node of this.snareSaturation.nodes) {
				node.disconnect()
			}
			this.snareSaturation = undefined
		}
		for (const panner of this.panners.values()) {
			panner.disconnect()
		}
		this.panners.clear()
		if (this.snareReverb) {
			for (const node of this.snareReverb.nodes) {
				node.disconnect()
			}
			this.snareReverb = undefined
		}
		this.output.disconnect()
		this.input.disconnect()
		this.compressor.disconnect()
		this.makeup.disconnect()
		this.dry.disconnect()
		this.wet.disconnect()
	}
}