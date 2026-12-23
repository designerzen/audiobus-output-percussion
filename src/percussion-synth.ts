import { PercussionRecipes, type EnvelopeScheduler } from "./percussion-recipes.ts"
import { getSharedNoiseBuffer } from "./percussion-buffers.ts"
import {
	DEFAULT_DRUM_KIT_PRESET,
	getDrumKitPreset,
	isDrumKitPresetId,
	type DrumKitPresetId
} from "./drum-kits.ts"
import { CHARACTER_HEADROOM, createCharacterCurve, type KitCharacter } from "./kit-character.ts"
import {
	COWBELL_VOICE,
	HAT_VOICE_PRESETS,
	KICK_PRESETS,
	SNARE_PRESETS,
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
	isPercussionPanningPresetId,
	type PercussionPanningPresetId
} from "./percussion-stereo.ts"
import { GENERAL_MIDI_PERCUSSION_NOTES } from "./percussion-note-map.ts"
import type {
	IPercussionOutput,
	PercussionHit,
	PercussionKitSnapshot,
	VoiceCustomization,
	VoiceParameterKey
} from "./percussion-types.ts"
import {
	DEFAULT_DRUM_COMPRESSOR_SETTINGS,
	sanitizeDrumCompressor,
	type DrumCompressorSettings
} from "./drum-compressor.ts"
import {
	applyVoiceParameters,
	getVoiceLength,
	getVoiceParameterDefaults,
	getVoicePreset,
	sanitizeVoicePatch
} from "./voice-parameters.ts"
import { generateRoomImpulse } from "./room-impulse.ts"

const FLOOR = 0.0001
const CHOKE_RELEASE = 0.006
const VOICE_STEAL_RELEASE = 0.005
const MAX_VOICES_PER_PART = 6
const positive = (value: number) => Math.max(FLOOR, value)
const noteNumberToFrequency = (note: number): number => 440 * 2 ** ((note - 69) / 12)
const TONE_OPEN = 20000
const TONE_CLOSED = 180
const TONE_LOW_CUT = 20
const TONE_LOW_CUT_MAX = 6000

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

/** A persistent mixer channel, so fader and filter moves also reach tails that are still ringing. */
interface VoiceStrip {
	input: GainNode
	lowpass?: BiquadFilterNode
	highpass?: BiquadFilterNode
	panner?: StereoPannerNode
	nodes: AudioNode[]
}

/** Reports every accepted hit with the context time it will sound. */
export type PercussionHitListener = (part: string, velocity: number, at: number) => void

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
	private readonly strips = new Map<string, Map<AudioNode, VoiceStrip>>()
	private readonly hitListeners = new Set<PercussionHitListener>()
	private snareSaturation?: SnareSaturationBus
	private snareReverb?: SnareReverbBus
	private snareReverbAmount = 0
	private stereoEnabled = true
	private panningPreset: PercussionPanningPresetId = DEFAULT_PERCUSSION_PANNING_PRESET
	private kitPreset: DrumKitPresetId = DEFAULT_DRUM_KIT_PRESET
	private compressorSettings: DrumCompressorSettings = { ...DEFAULT_DRUM_COMPRESSOR_SETTINGS }
	/** The active kit's complete version of every part it reshapes. */
	private readonly kitVoices = new Map<string, object>()
	private characterNodes: AudioNode[] = []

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

	/** How far the bus compressor is pulling the kit down right now, in dB (0 or negative). */
	getGainReduction(): number {
		return this.compressorSettings.compressorEnabled ? (this.compressor.reduction ?? 0) : 0
	}

	/** Watches accepted hits, whatever played them. Returns a function that stops watching. */
	onHit(listener: PercussionHitListener): () => void {
		this.hitListeners.add(listener)
		return () => {
			this.hitListeners.delete(listener)
		}
	}

	setKitPreset(presetId: DrumKitPresetId): void {
		const preset = getDrumKitPreset(presetId)
		if (preset.id === this.kitPreset) {
			return
		}
		this.kitPreset = preset.id
		this.kitVoices.clear()
		for (const [part, voice] of Object.entries(preset.voices)) {
			this.kitVoices.set(part, { ...getVoicePreset(part), ...voice })
		}
		this.recipes.forgetBuffers()
		this.applyCharacter(preset.character)
	}

	/** Puts the kit's converters and preamp in front of the bus, or takes them out again. */
	private applyCharacter(character: Readonly<KitCharacter> | undefined): void {
		const wanted =
			character &&
			typeof this.context.createWaveShaper === "function" &&
			typeof this.context.createBiquadFilter === "function"
		if (!wanted && this.characterNodes.length === 0) {
			return
		}
		this.input.disconnect()
		for (const node of this.characterNodes) {
			node.disconnect()
		}
		this.characterNodes = []
		let last: AudioNode = this.input
		const append = <T extends AudioNode>(node: T): T => {
			last.connect(node)
			last = node
			this.characterNodes.push(node)
			return node
		}
		if (wanted) {
			append(this.context.createGain()).gain.value = 1 / CHARACTER_HEADROOM
			append(this.context.createWaveShaper()).curve = createCharacterCurve(character)
			append(this.context.createGain()).gain.value = CHARACTER_HEADROOM
			if (character.bandwidth) {
				// Two sections make a fourth-order Butterworth, close to a sampler's output filter.
				for (const q of [-5.33, 2.32]) {
					const filter = append(this.context.createBiquadFilter())
					filter.type = "lowpass"
					filter.frequency.value = Math.min(
						this.context.sampleRate * 0.45,
						character.bandwidth
					)
					filter.Q.value = q
				}
			}
		}
		last.connect(this.dry)
		last.connect(this.compressor)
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
		const next: VoiceCustomization = { ...this.customVoices.get(part) }
		Object.assign(next, sanitizeVoicePatch(part, patch))
		for (const key of Object.keys(next) as Array<keyof VoiceCustomization>) {
			if (next[key] === undefined) {
				delete next[key]
			}
		}
		if (Object.keys(next).length > 0) {
			this.customVoices.set(part, next)
		} else {
			this.customVoices.delete(part)
		}
		this.applyPanning()
		this.applyStrips(part)
	}

	/** Synthesis values the active kit gives this part before any customization. */
	getVoiceDefaults(part: string): Partial<Record<VoiceParameterKey, number>> {
		return getVoiceParameterDefaults(part, this.kitVoice(part))
	}

	/** Seconds a full hit of this part takes to die away with its current decay. */
	getVoiceLength(part: string): number {
		return getVoiceLength(part, this.kitVoice(part)) * (this.customVoices.get(part)?.decay ?? 1)
	}

	/** Where this part sits in the stereo field, from its own setting or the kit's preset. */
	getVoicePan(part: string): number {
		return this.customVoices.get(part)?.pan ?? this.getKitPan(part)
	}

	/** Where the kit's stereo preset puts this part. */
	getKitPan(part: string): number {
		const group = getPanGroupForPart(part)
		return group ? (getPercussionStereoPositions(this.panningPreset)[group] ?? 0) : 0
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
		for (const customised of part ? [part] : this.strips.keys()) {
			this.applyStrips(customised)
		}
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

	/** Applies any saved subset; unknown ids and out-of-range values are ignored or bounded. */
	importPreset(snapshot: Partial<PercussionKitSnapshot>): void {
		if (isDrumKitPresetId(snapshot.kitPreset)) {
			this.setKitPreset(snapshot.kitPreset)
		}
		if (isPercussionPanningPresetId(snapshot.panningPreset)) {
			this.setPanningPreset(snapshot.panningPreset)
		}
		if (typeof snapshot.stereoEnabled === "boolean") {
			this.setStereoEnabled(snapshot.stereoEnabled)
		}
		if (typeof snapshot.snareReverb === "number") {
			this.setSnareReverb(snapshot.snareReverb)
		}
		if (snapshot.compressor && typeof snapshot.compressor === "object") {
			this.setCompressor(sanitizeDrumCompressor(snapshot.compressor, this.compressorSettings))
		}
		if (snapshot.voices && typeof snapshot.voices === "object") {
			this.resetVoiceCustomization()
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
			// The snare family shares one saturation bus, so it is panned here rather than per strip.
			const override = group === "snare" ? this.customVoices.get("snare")?.pan : undefined
			const pan = this.stereoEnabled ? (override ?? positions[group] ?? 0) : 0
			panner.pan.setValueAtTime(pan, now)
		}
		for (const part of this.strips.keys()) {
			this.applyStrips(part)
		}
	}

	private kitVoice<T extends object>(part: string): T | undefined {
		return this.kitVoices.get(part) as T | undefined
	}

	private isSnareFamily(part: string): boolean {
		return getPanGroupForPart(part) === "snare"
	}

	/** Puts the part's level, tone and pan in front of `destination` once any of them is customised. */
	private throughStrip(part: string, destination: AudioNode): AudioNode {
		const custom = this.customVoices.get(part)
		const existing = this.strips.get(part)?.get(destination)
		if (existing) {
			return existing.input
		}
		const needed =
			(custom?.level ?? 1) !== 1 ||
			(custom?.tone ?? 0) !== 0 ||
			(custom?.pan !== undefined && !this.isSnareFamily(part))
		if (!needed) {
			return destination
		}
		const input = this.context.createGain()
		const strip: VoiceStrip = { input, nodes: [input] }
		let last: AudioNode = input
		const append = <T extends AudioNode>(node: T): T => {
			last.connect(node)
			last = node
			strip.nodes.push(node)
			return node
		}
		if (typeof this.context.createBiquadFilter === "function") {
			strip.lowpass = append(this.context.createBiquadFilter())
			strip.lowpass.type = "lowpass"
			strip.highpass = append(this.context.createBiquadFilter())
			strip.highpass.type = "highpass"
		}
		if (!this.isSnareFamily(part) && typeof this.context.createStereoPanner === "function") {
			strip.panner = append(this.context.createStereoPanner())
		}
		last.connect(destination)
		let strips = this.strips.get(part)
		if (!strips) {
			this.strips.set(part, (strips = new Map()))
		}
		strips.set(destination, strip)
		this.applyStrips(part, true)
		return input
	}

	private applyStrips(part: string, immediately = false): void {
		const strips = this.strips.get(part)
		if (!strips) {
			return
		}
		const custom = this.customVoices.get(part)
		const now = this.context.currentTime
		const nyquist = this.context.sampleRate * 0.45
		const move = (parameter: AudioParam, value: number) => {
			if (immediately) {
				parameter.setValueAtTime(value, now)
			} else {
				parameter.setTargetAtTime(value, now, 0.01)
			}
		}
		const tone = custom?.tone ?? 0
		const lowpass = TONE_OPEN * (TONE_CLOSED / TONE_OPEN) ** Math.max(0, -tone)
		const highpass = TONE_LOW_CUT * (TONE_LOW_CUT_MAX / TONE_LOW_CUT) ** Math.max(0, tone)
		for (const strip of strips.values()) {
			move(strip.input.gain, custom?.level ?? 1)
			if (strip.lowpass && strip.highpass) {
				move(strip.lowpass.frequency, Math.min(nyquist, lowpass))
				move(strip.highpass.frequency, Math.min(nyquist, highpass))
			}
			if (strip.panner) {
				move(strip.panner.pan, this.stereoEnabled ? this.getVoicePan(part) : 0)
			}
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
		const panner = group ? this.panners.get(group) : undefined
		// A part's own pan replaces its group's, so it skips the group panner.
		const ownPan = this.customVoices.get(part)?.pan !== undefined && group !== "snare"
		if (panner && !ownPan) {
			return panner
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
		if (custom?.level === 0) {
			return
		}
		const velocity = Math.min(1, hit.velocity)
		const baseScale = Number.isFinite(hit.lengthScale) ? Math.max(0.001, hit.lengthScale!) : 1
		const scale = baseScale * (custom?.decay ?? 1)
		const basePitch =
			hit.tuningNote === undefined ? 1 : noteNumberToFrequency(hit.tuningNote) / 42
		const pitchScale = basePitch * 2 ** ((custom?.tuning ?? 0) / 12)

		if (part === "hatClosed" || part === "hatPedal") {
			this.chokePart("hatOpen", at)
		}
		this.enforceVoiceCap(part, at)
		if (this.isSnareFamily(part) && this.stereoEnabled) {
			this.panSnareFamily(part, at)
		}
		for (const listener of this.hitListeners) {
			listener(part, velocity, at)
		}

		if (part === "kick" || part === "kickAcoustic") {
			const base = this.kitVoice<KickOptions>(part) ?? KICK_PRESETS[part]
			const preset = applyVoiceParameters(part, base, custom)
			this.triggerKick(part, preset, at, velocity, scale, pitchScale)
			return
		}
		if (part === "snare" || part === "snareElectric") {
			const base = this.kitVoice<SnareOptions>(part) ?? SNARE_PRESETS[part]
			const preset = applyVoiceParameters(part, base, custom)
			this.triggerSnare(part, preset, at, velocity, scale, pitchScale)
			return
		}
		if (part === "hatClosed" || part === "hatOpen" || part === "hatPedal") {
			const base = this.kitVoice<HatVoiceOptions>(part) ?? HAT_VOICE_PRESETS[part]
			const preset = applyVoiceParameters(part, base, custom)
			this.triggerHat(part, preset, at, velocity, scale, pitchScale)
			return
		}
		if (note === 56) {
			this.triggerCowbell(part, at, velocity, scale, pitchScale)
			return
		}
		this.recipes.trigger(part, at, velocity, scale, pitchScale, custom, this.kitVoice(part))
	}

	/** The family shares one panner, so once any member has its own pan each hit sets the position. */
	private panSnareFamily(part: string, at: number): void {
		const panner = this.panners.get("snare")
		if (!panner) {
			return
		}
		for (const [member, custom] of this.customVoices) {
			if (custom.pan !== undefined && this.isSnareFamily(member)) {
				panner.pan.setValueAtTime(this.getVoicePan(part), at)
				return
			}
		}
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
		const voice = applyVoiceParameters(
			part,
			this.kitVoice<typeof COWBELL_VOICE>(part) ?? COWBELL_VOICE,
			this.customVoices.get(part)
		)
		const duration = Math.max(0.02, voice.length * scale)
		const nyquist = this.context.sampleRate * 0.45
		const bandpass = this.context.createBiquadFilter()
		bandpass.type = "bandpass"
		bandpass.frequency.setValueAtTime(Math.min(voice.bandpassStart, nyquist), at)
		bandpass.frequency.exponentialRampToValueAtTime(
			Math.min(voice.bandpassEnd, nyquist),
			at + Math.min(duration, 0.2 * scale)
		)
		const oscillators = [voice.startFrequency, voice.endFrequency].map((frequency) => {
			const source = this.context.createOscillator()
			source.type = "square"
			source.frequency.setValueAtTime(frequency * pitchScale, at)
			source.connect(bandpass)
			return source
		})
		this.voiceGroup(oscillators, [bandpass], part, at, velocity * voice.outputGain, duration)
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
		if (nodes.length > 0) {
			nodes.at(-1)!.connect(envelope)
		} else {
			for (const source of sources) {
				source.connect(envelope)
			}
		}
		envelope.connect(this.throughStrip(part, destination))
		const voice: PercussionVoice = {
			sources,
			envelope,
			nodes: [...nodes, envelope],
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
		for (const node of this.characterNodes) {
			node.disconnect()
		}
		this.characterNodes = []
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
		for (const strips of this.strips.values()) {
			for (const strip of strips.values()) {
				for (const node of strip.nodes) {
					node.disconnect()
				}
			}
		}
		this.strips.clear()
		this.hitListeners.clear()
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