import { PercussionRecipes, type EnvelopeScheduler } from "./percussion-recipes.ts"
import { getSharedNoiseBuffer } from "./percussion-buffers.ts"
import {
	DEFAULT_DRUM_KIT_PRESET,
	getDrumKitPreset,
	isDrumKitPresetId,
	type DrumKitPresetId
} from "./drum-kits.ts"
import { CHARACTER_HEADROOM, createCharacterCurve, type KitCharacter } from "./kit-character.ts"
import { getPartBalance } from "./kit-balance.ts"
import { KIT_TRIMS } from "./level-trims.ts"
import {
	COWBELL_VOICE,
	HAT_VOICE_PRESETS,
	KICK_PRESETS,
	SNARE_PRESETS,
	type CowbellVoiceOptions,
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
	setStartFrequency,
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
	MasterToneSettings,
	PercussionHit,
	PercussionKitSnapshot,
	PercussionRoomSettings,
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
	getVoiceBaseFrequency,
	getVoiceLength,
	getVoiceParameterDefaults,
	getVoicePreset,
	sanitizeVoicePatch
} from "./voice-parameters.ts"
import {
	DEFAULT_PERCUSSION_TUNING,
	resolvePartTuningRatio,
	sanitizePercussionTuning,
	type PercussionTuningSettings
} from "./percussion-tuning.ts"
import {
	DEFAULT_MASTER_TONE,
	DEFAULT_PERCUSSION_ROOM,
	sanitizeMasterTone,
	sanitizePercussionRoom
} from "./bus-presets.ts"
import { generateRoomImpulse } from "./room-impulse.ts"

const FLOOR = 0.0001
const CHOKE_RELEASE = 0.006
const VOICE_STEAL_RELEASE = 0.005
const MAX_HITS_PER_PART = 6
const HAT_DRIFT_CENTS = 6
const positive = (value: number) => Math.max(FLOOR, value)
const noteNumberToFrequency = (note: number): number => 440 * 2 ** ((note - 69) / 12)
const TONE_OPEN = 20000
const TONE_CLOSED = 180
const TONE_LOW_CUT = 20
const TONE_LOW_CUT_MAX = 6000

const SHARED_SATURATION_CURVE = createSnareSaturationCurve()
const SATURATION_REFERENCE = 0.6

/** What the shared curve turns a positive input into. */
const getSaturationLevel = (input: number): number =>
	SHARED_SATURATION_CURVE[
		Math.round(((Math.min(1, input) + 1) / 2) * (SHARED_SATURATION_CURVE.length - 1))
	]

/** Loudest level the clean paths below carry, where 1 is full scale. */
const HEADROOM = 4
const CEILING_KNEE = 0.8
const CEILING = 0.98
/** Wave shaper input is +-1, so signals enter these curves divided by `HEADROOM`. */
const CEILING_CURVE = createCeilingCurve()
const CLEAN_CURVE = new Float32Array([-HEADROOM, 0, HEADROOM])

/** Leaves everything below the knee untouched and rounds peaks off under full scale. */
function createCeilingCurve(size = 16385): Float32Array<ArrayBuffer> {
	const curve = new Float32Array(size)
	const room = CEILING - CEILING_KNEE
	for (let index = 0; index < size; index++) {
		const input = ((index * 2) / (size - 1) - 1) * HEADROOM
		const level = Math.abs(input)
		curve[index] =
			level <= CEILING_KNEE
				? input
				: Math.sign(input) *
					(CEILING_KNEE + room * Math.tanh((level - CEILING_KNEE) / room))
	}
	return curve
}

interface PercussionVoice {
	sources: AudioScheduledSourceNode[]
	/** Follows the envelope, sets the drum's place in the mix and closes if the voice is cut short. */
	fade: GainNode
	/** Resting gain of `fade`. */
	balance: number
	nodes: AudioNode[]
	part: string
	startAt: number
	stopAt: number
	remaining: number
	disposed: boolean
}

interface KitRoomBus {
	snareInput: GainNode
	snareSend: GainNode
	kitTap: GainNode
	wetInput: GainNode
	preDelay: DelayNode
	convolver: ConvolverNode
	lowCut: BiquadFilterNode
	wetLevel: GainNode
	nodes: AudioNode[]
	/** Impulse parameters currently loaded in `convolver.buffer`. */
	impulseSize: number
	impulseTone: number
}

/** One snare's drive and presence stage. Its mixer strip follows, so the fader never changes the drive. */
interface SnareSaturationBus {
	input: GainNode
	drive: GainNode
	tone: BiquadFilterNode
	wet: GainNode
	dry: GainNode
	presence: BiquadFilterNode
	/** The snare's place in the mix, after the drive so it never changes it. */
	balance: GainNode
	/** What the bus currently feeds. */
	target?: AudioNode
	nodes: AudioNode[]
}

/** A persistent mixer channel, so fader, filter, saturation and room moves reach ringing tails. */
interface VoiceStrip {
	input: GainNode
	lowpass?: BiquadFilterNode
	highpass?: BiquadFilterNode
	satDrive?: GainNode
	satShaper?: WaveShaperNode
	satTrim?: GainNode
	roomSend?: GainNode
	/** Only for a drum with a pan of its own; the others keep their group's panner. */
	panner?: StereoPannerNode
	destination: AudioNode
	nodes: AudioNode[]
}

/** Reports every accepted hit with the context time it will sound. */
export type PercussionHitListener = (part: string, velocity: number, at: number) => void

/** Small native Web Audio kit with PhotoSYNTH voice engines, shared effect buses, and per-voice customization. */
export class PercussionSynth implements IPercussionOutput {
	readonly output: GainNode
	/** The player's volume and the kit's trim, ahead of the ceiling. */
	private readonly level: GainNode
	private readonly ceiling?: WaveShaperNode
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
	private readonly snareBuses = new Map<string, SnareSaturationBus>()
	private roomBus?: KitRoomBus
	private snareReverbAmount = 0
	private roomSettings: PercussionRoomSettings = { ...DEFAULT_PERCUSSION_ROOM }
	private masterTone: MasterToneSettings = { ...DEFAULT_MASTER_TONE }
	private tuningSettings: PercussionTuningSettings = { ...DEFAULT_PERCUSSION_TUNING }
	private stereoEnabled = true
	private panningPreset: PercussionPanningPresetId = DEFAULT_PERCUSSION_PANNING_PRESET
	private kitPreset: DrumKitPresetId = DEFAULT_DRUM_KIT_PRESET
	private compressorSettings: DrumCompressorSettings = { ...DEFAULT_DRUM_COMPRESSOR_SETTINGS }
	/** The active kit's complete version of every part it reshapes. */
	private readonly kitVoices = new Map<string, object>()
	private kitCharacter?: Readonly<KitCharacter>
	private characterNodes: AudioNode[] = []
	private volume = 0.55

	constructor(
		private readonly context: AudioContext,
		destination: AudioNode = context.destination
	) {
		this.output = context.createGain()
		this.output.connect(destination)
		this.input = context.createGain()
		this.compressor = context.createDynamicsCompressor()
		this.makeup = context.createGain()
		this.dry = context.createGain()
		this.wet = context.createGain()
		this.level = context.createGain()
		if (typeof context.createWaveShaper === "function") {
			this.ceiling = context.createWaveShaper()
			this.ceiling.curve = CEILING_CURVE
			this.level.connect(this.ceiling)
			this.ceiling.connect(this.output)
		} else {
			this.level.connect(this.output)
		}
		this.level.gain.value = this.outputLevel()
		this.input.connect(this.dry)
		this.dry.connect(this.level)
		this.input.connect(this.compressor)
		this.compressor.connect(this.makeup)
		this.makeup.connect(this.wet)
		this.wet.connect(this.level)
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
	}

	setVolume(volume: number): void {
		this.volume = volume
		this.applyLevel()
	}

	private applyLevel(): void {
		this.level.gain.setTargetAtTime(this.outputLevel(), this.context.currentTime, 0.01)
	}

	private outputLevel(): number {
		const trim = 10 ** ((KIT_TRIMS[this.kitPreset] ?? 0) / 20)
		return (this.volume * trim) / (this.ceiling ? HEADROOM : 1)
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

	setTuningSettings(patch: Readonly<Partial<PercussionTuningSettings>>): void {
		this.tuningSettings = sanitizePercussionTuning(patch, this.tuningSettings)
	}

	getTuningSettings(): PercussionTuningSettings {
		return { ...this.tuningSettings }
	}

	/** Resting fundamental frequency (in Hz) of a pitched drum after kit, tuning and voice edits. */
	getEffectivePartFrequency(part: string, kitSemitones = 0): number | undefined {
		const base = this.kitVoice<object>(part) ?? getVoicePreset(part)
		const custom = this.customVoices.get(part)
		const merged = base ? applyVoiceParameters(part, base, custom) : undefined
		const baseHz = getVoiceBaseFrequency(part, merged)
		if (baseHz === undefined) {
			return undefined
		}
		const tuningRatio = resolvePartTuningRatio(part, baseHz, this.tuningSettings)
		const semitoneShift = kitSemitones + (custom?.tuning ?? 0)
		const fineCents = custom?.fineTuning ?? 0
		return baseHz * tuningRatio * 2 ** (semitoneShift / 12 + fineCents / 1200)
	}

	setRoom(patch: Readonly<Partial<PercussionRoomSettings>>): void {
		this.roomSettings = sanitizePercussionRoom(patch, this.roomSettings)
		const needsRoom =
			this.roomSettings.kitSend > 0 ||
			this.snareReverbAmount > 0 ||
			this.hasAnyVoiceRoomSend()
		if (needsRoom && !this.roomBus) {
			this.createRoomBus()
		}
		this.updateRoomBus()
	}

	getRoom(): PercussionRoomSettings {
		return { ...this.roomSettings }
	}

	setMasterTone(patch: Readonly<Partial<MasterToneSettings>>): void {
		this.masterTone = sanitizeMasterTone(patch, this.masterTone)
		this.applyMasterChain()
	}

	getMasterTone(): MasterToneSettings {
		return { ...this.masterTone }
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
		this.kitCharacter = preset.character
		this.applyLevel()
		this.applyMasterChain()
	}

	private hasMasterToneEdits(): boolean {
		const t = this.masterTone
		return (
			t.lowGain !== 0 ||
			t.midGain !== 0 ||
			t.highGain !== 0 ||
			t.busDrive > 0 ||
			t.bitDepth < 16 ||
			t.bandwidth < 20000
		)
	}

	/** Puts the kit's converters, preamp and user master EQ/drive in front of the bus. */
	private applyMasterChain(): void {
		const character = this.kitCharacter
		const tone = this.masterTone
		const hasTone = this.hasMasterToneEdits()
		const canFilter = typeof this.context.createBiquadFilter === "function"
		const canShape = typeof this.context.createWaveShaper === "function"
		const wanted = Boolean(
			(character && canShape && canFilter) || (hasTone && (canFilter || canShape))
		)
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
			const nyquist = this.context.sampleRate * 0.45
			if (canFilter && tone.lowGain !== 0) {
				const low = append(this.context.createBiquadFilter())
				low.type = "lowshelf"
				low.frequency.value = Math.min(nyquist, 90)
				if (low.gain) {
					low.gain.value = tone.lowGain
				}
			}
			if (canFilter && tone.midGain !== 0) {
				const mid = append(this.context.createBiquadFilter())
				mid.type = "peaking"
				mid.frequency.value = Math.min(nyquist, 1200)
				if (mid.Q) {
					mid.Q.value = 0.9
				}
				if (mid.gain) {
					mid.gain.value = tone.midGain
				}
			}
			if (canFilter && tone.highGain !== 0) {
				const high = append(this.context.createBiquadFilter())
				high.type = "highshelf"
				high.frequency.value = Math.min(nyquist, 8000)
				if (high.gain) {
					high.gain.value = tone.highGain
				}
			}
			const combinedDrive =
				character?.drive || tone.busDrive > 0
					? (character?.drive ?? 1) * (1 + tone.busDrive * 3.5)
					: undefined
			const combinedBits =
				tone.bitDepth < 16
					? Math.min(character?.bits ?? 16, tone.bitDepth)
					: character?.bits
			const combinedBandwidth =
				tone.bandwidth < 20000
					? Math.min(character?.bandwidth ?? 20000, tone.bandwidth)
					: character?.bandwidth
			if (canShape && (combinedDrive !== undefined || combinedBits !== undefined)) {
				append(this.context.createGain()).gain.value = 1 / CHARACTER_HEADROOM
				if (combinedDrive !== undefined) {
					const saturator = append(this.context.createWaveShaper())
					saturator.curve = createCharacterCurve({ drive: combinedDrive })
					saturator.oversample = "2x"
				}
				if (combinedBits !== undefined) {
					// Not oversampled: the aliasing is what makes a coarse converter sound like one.
					const converter = append(this.context.createWaveShaper())
					converter.curve = createCharacterCurve({
						bits: combinedBits,
						companded: character?.companded
					})
				}
				append(this.context.createGain()).gain.value = CHARACTER_HEADROOM
			}
			if (canFilter && combinedBandwidth) {
				// Two sections make a fourth-order Butterworth, close to a sampler's output filter.
				for (const q of [-5.33, 2.32]) {
					const filter = append(this.context.createBiquadFilter())
					filter.type = "lowpass"
					filter.frequency.value = Math.min(nyquist, combinedBandwidth)
					if (filter.Q) {
						filter.Q.value = q
					}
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

	getStereoEnabled(): boolean {
		return this.stereoEnabled
	}

	setStereoEnabled(enabled: boolean): void {
		this.stereoEnabled = Boolean(enabled)
		this.applyPanning()
	}

	setSnareReverb(amount: number): void {
		const clamped = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0
		this.snareReverbAmount = clamped
		if (clamped > 0 && !this.roomBus) {
			this.createRoomBus()
		}
		this.updateRoomBus()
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
		if ((next.roomSend ?? 0) > 0 && !this.roomBus) {
			this.createRoomBus()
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
			tuningSettings: this.getTuningSettings(),
			room: this.getRoom(),
			masterTone: this.getMasterTone(),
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
		if (snapshot.room && typeof snapshot.room === "object") {
			this.setRoom(snapshot.room)
		}
		if (snapshot.masterTone && typeof snapshot.masterTone === "object") {
			this.setMasterTone(snapshot.masterTone)
		}
		if (snapshot.tuningSettings && typeof snapshot.tuningSettings === "object") {
			this.setTuningSettings(snapshot.tuningSettings)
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

	/** Gain that places this drum in the mix. A voicing brings its own sound, so it is placed like the Studio's. */
	private getBalance(part: string): number {
		const voiced = this.customVoices.get(part)?.trim !== undefined
		return 10 ** (getPartBalance(voiced ? DEFAULT_DRUM_KIT_PRESET : this.kitPreset, part) / 20)
	}

	private hasAnySolo(): boolean {
		for (const custom of this.customVoices.values()) {
			if (custom.solo) {
				return true
			}
		}
		return false
	}

	private hasAnyVoiceRoomSend(): boolean {
		for (const custom of this.customVoices.values()) {
			if ((custom.roomSend ?? 0) > 0) {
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

	/** Puts the part's level, tone, saturation, room send and pan in front of `destination`. */
	private throughStrip(part: string, destination: AudioNode): AudioNode {
		const custom = this.customVoices.get(part)
		const existing = this.strips.get(part)?.get(destination)
		if (existing) {
			// Lazily attach saturation or room send if edited after the strip was created.
			this.ensureStripExtras(part, existing, custom)
			return existing.input
		}
		const needed =
			(custom?.level ?? 1) !== 1 ||
			(custom?.trim ?? 1) !== 1 ||
			(custom?.tone ?? 0) !== 0 ||
			(custom?.saturation ?? 0) > 0 ||
			(custom?.roomSend ?? 0) > 0 ||
			(custom?.pan !== undefined && !this.isSnareFamily(part))
		if (!needed) {
			return destination
		}
		const input = this.context.createGain()
		const strip: VoiceStrip = { input, destination, nodes: [input] }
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
			if (strip.highpass.Q) {
				// Flat above the cut; the default resonance would lift a low kick.
				strip.highpass.Q.value = -3.01
			}
		}
		if (typeof this.context.createWaveShaper === "function") {
			strip.satDrive = append(this.context.createGain())
			strip.satShaper = append(this.context.createWaveShaper())
			strip.satTrim = append(this.context.createGain())
		}
		last.connect(destination)
		this.ensureStripExtras(part, strip, custom)
		let strips = this.strips.get(part)
		if (!strips) {
			this.strips.set(part, (strips = new Map()))
		}
		strips.set(destination, strip)
		this.applyStrips(part, true)
		return input
	}

	private ensureStripExtras(
		part: string,
		strip: VoiceStrip,
		custom: Readonly<VoiceCustomization> | undefined
	): void {
		const end = strip.satTrim ?? strip.highpass ?? strip.input
		if (
			custom?.pan !== undefined &&
			!strip.panner &&
			!this.isSnareFamily(part) &&
			typeof this.context.createStereoPanner === "function"
		) {
			const makeup = this.context.createGain()
			// A centred panner costs 3 dB, which drums outside the pan groups do not pay otherwise.
			makeup.gain.value = getPanGroupForPart(part) ? 1 : Math.SQRT2
			strip.panner = this.context.createStereoPanner()
			end.disconnect(strip.destination)
			end.connect(makeup)
			makeup.connect(strip.panner)
			strip.panner.connect(strip.destination)
			strip.nodes.push(makeup, strip.panner)
		}
		if ((custom?.roomSend ?? 0) > 0 && !strip.roomSend) {
			if (!this.roomBus) {
				this.createRoomBus()
			}
			if (this.roomBus) {
				const tap = this.context.createGain()
				end.connect(tap)
				tap.connect(this.roomBus.wetInput)
				strip.roomSend = tap
				strip.nodes.push(tap)
			}
		}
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
		const sat = custom?.saturation ?? 0
		// Peaks at the reference keep their level, so the drive adds grit from zero without a jump.
		const satDrive = sat > 0 ? 0.1 + sat * 4.95 : 1
		const satTrim =
			sat > 0 ? SATURATION_REFERENCE / getSaturationLevel(SATURATION_REFERENCE * satDrive) : 1
		for (const strip of strips.values()) {
			this.ensureStripExtras(part, strip, custom)
			const level = (custom?.level ?? 1) * (custom?.trim ?? 1)
			// After the saturation when there is one, so the fader does not change the drive.
			move(strip.input.gain, strip.satTrim ? 1 : level)
			if (strip.lowpass && strip.highpass) {
				move(strip.lowpass.frequency, Math.min(nyquist, lowpass))
				move(strip.highpass.frequency, Math.min(nyquist, highpass))
			}
			if (strip.satShaper && strip.satDrive && strip.satTrim) {
				// Without a curve the shaper passes sound through untouched.
				strip.satShaper.curve = sat > 0 ? SHARED_SATURATION_CURVE : null
				strip.satShaper.oversample = sat > 0 ? "2x" : "none"
				move(strip.satDrive.gain, satDrive)
				move(strip.satTrim.gain, satTrim * level)
			}
			if (strip.roomSend) {
				move(strip.roomSend.gain, custom?.roomSend ?? 0)
			}
			if (strip.panner) {
				move(strip.panner.pan, this.stereoEnabled ? this.getVoicePan(part) : 0)
			}
		}
	}

	private getSnareBus(part: string): SnareSaturationBus | undefined {
		const existing = this.snareBuses.get(part)
		if (existing) {
			return existing
		}
		if (
			typeof this.context.createWaveShaper !== "function" ||
			typeof this.context.createBiquadFilter !== "function"
		) {
			return undefined
		}
		const input = this.context.createGain()
		const dry = this.context.createGain()
		// Oversampling delays the crunch, so the clean path takes the same route to stay in phase.
		const clean = this.context.createWaveShaper()
		clean.curve = CLEAN_CURVE
		clean.oversample = "2x"
		const drive = this.context.createGain()
		const shaper = this.context.createWaveShaper()
		shaper.curve = SHARED_SATURATION_CURVE
		shaper.oversample = "2x"
		const tone = this.context.createBiquadFilter()
		tone.type = "lowpass"
		tone.frequency.value = Math.min(this.context.sampleRate * 0.45, 7200)
		const wet = this.context.createGain()
		const presence = this.context.createBiquadFilter()
		presence.type = "peaking"
		presence.frequency.value = Math.min(this.context.sampleRate * 0.45, 3200)
		if (presence.Q) {
			presence.Q.value = 1.15
		}
		if (presence.gain) {
			presence.gain.value = 0
		}
		input.connect(dry)
		dry.connect(clean)
		clean.connect(presence)
		input.connect(drive)
		drive.connect(shaper)
		shaper.connect(tone)
		tone.connect(wet)
		wet.connect(presence)
		const balance = this.context.createGain()
		presence.connect(balance)
		const bus: SnareSaturationBus = {
			input,
			drive,
			tone,
			wet,
			dry,
			presence,
			balance,
			nodes: [input, dry, clean, drive, shaper, tone, wet, presence, balance]
		}
		this.snareBuses.set(part, bus)
		return bus
	}

	private createRoomBus(): void {
		if (
			typeof this.context.createConvolver !== "function" ||
			typeof this.context.createDelay !== "function" ||
			typeof this.context.createBiquadFilter !== "function"
		) {
			return
		}
		const snareInput = this.context.createGain()
		const snareSend = this.context.createGain()
		const kitTap = this.context.createGain()
		const wetInput = this.context.createGain()
		const preDelay = this.context.createDelay(0.1)
		const convolver = this.context.createConvolver()
		const lowCut = this.context.createBiquadFilter()
		const wetLevel = this.context.createGain()
		snareSend.gain.value = this.snareReverbAmount
		kitTap.gain.value = this.roomSettings.kitSend
		preDelay.delayTime.value = this.roomSettings.preDelay
		convolver.buffer = generateRoomImpulse(this.context, {
			length: this.roomSettings.size,
			tone: this.roomSettings.tone,
			preDelay: 0
		})
		lowCut.type = "highpass"
		lowCut.frequency.value = 260
		if (lowCut.Q) {
			lowCut.Q.value = 0.5
		}
		wetLevel.gain.value = 0.68
		snareInput.connect(this.input)
		snareInput.connect(snareSend)
		snareSend.connect(wetInput)
		kitTap.connect(wetInput)
		wetInput.connect(preDelay)
		preDelay.connect(convolver)
		convolver.connect(lowCut)
		lowCut.connect(wetLevel)
		wetLevel.connect(this.input)
		this.roomBus = {
			snareInput,
			snareSend,
			kitTap,
			wetInput,
			preDelay,
			convolver,
			lowCut,
			wetLevel,
			nodes: [snareInput, snareSend, kitTap, wetInput, preDelay, convolver, lowCut, wetLevel],
			impulseSize: this.roomSettings.size,
			impulseTone: this.roomSettings.tone
		}
		const snarePanner = this.panners.get("snare")
		if (snarePanner) {
			snarePanner.disconnect()
			snarePanner.connect(snareInput)
		}
		for (const [group, panner] of this.panners) {
			if (group !== "snare") {
				panner.connect(kitTap)
			}
		}
	}

	private updateRoomBus(): void {
		const room = this.roomBus
		if (!room) {
			return
		}
		const now = this.context.currentTime
		room.snareSend.gain.setTargetAtTime(this.snareReverbAmount, now, 0.01)
		room.kitTap.gain.setTargetAtTime(this.roomSettings.kitSend, now, 0.01)
		room.preDelay.delayTime.setTargetAtTime(this.roomSettings.preDelay, now, 0.01)
		if (
			Math.abs(room.impulseSize - this.roomSettings.size) > 0.01 ||
			Math.abs(room.impulseTone - this.roomSettings.tone) > 0.01
		) {
			room.convolver.buffer = generateRoomImpulse(this.context, {
				length: this.roomSettings.size,
				tone: this.roomSettings.tone,
				preDelay: 0
			})
			room.impulseSize = this.roomSettings.size
			room.impulseTone = this.roomSettings.tone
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
		return (part === "snare" || part === "snareElectric") && this.roomBus
			? this.roomBus.snareInput
			: this.input
	}

	private strikeDynamics(part: string, velocity: number, at: number) {
		let tracker = this.dynamics.get(part)
		if (!tracker) {
			tracker = createPercussionDynamics()
			this.dynamics.set(part, tracker)
		}
		return tracker({ velocity, dynamicsAmount: this.tuningSettings.dynamicsAmount }, at)
	}

	/** Fades out the whole oldest hit, with every layer it is made of. */
	private enforceVoiceCap(part: string, at: number): void {
		const ringing = [...this.voices].filter(
			(voice) => voice.part === part && voice.startAt <= at && voice.stopAt > at
		)
		const hits = new Set(ringing.map(({ startAt }) => startAt))
		if (hits.size < MAX_HITS_PER_PART) {
			return
		}
		const oldest = Math.min(...hits)
		for (const voice of ringing) {
			if (voice.startAt === oldest) {
				this.fadeAndStopVoice(voice, at, VOICE_STEAL_RELEASE)
			}
		}
	}

	private fadeAndStopVoice(voice: PercussionVoice, at: number, release: number): void {
		const stopAt = Math.min(voice.stopAt, at + release)
		const gain = voice.fade.gain
		gain.setValueAtTime(voice.balance, at)
		gain.linearRampToValueAtTime(0, stopAt)
		for (const source of voice.sources) {
			source.stop(stopAt)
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
		const rawVelocity = Math.min(1, hit.velocity)
		const velSens = custom?.velocitySensitivity ?? 1
		const velocity = velSens === 1 ? rawVelocity : rawVelocity * velSens + 0.8 * (1 - velSens)
		const baseScale = Number.isFinite(hit.lengthScale) ? Math.max(0.001, hit.lengthScale!) : 1
		const scale = baseScale * (custom?.decay ?? 1)
		const basePitch =
			hit.tuningNote === undefined ? 1 : noteNumberToFrequency(hit.tuningNote) / 42
		const kitPresetVoice = this.kitVoice<object>(part) ?? getVoicePreset(part)
		const tunedVoice = kitPresetVoice
			? applyVoiceParameters(part, kitPresetVoice, custom)
			: undefined
		const baseFreq = getVoiceBaseFrequency(part, tunedVoice)
		const tuningRatio = resolvePartTuningRatio(part, baseFreq, this.tuningSettings)
		const fineRatio = custom?.fineTuning ? 2 ** (custom.fineTuning / 1200) : 1
		const humanizeRatio =
			this.tuningSettings.pitchHumanize > 0
				? 2 ** (((Math.random() * 2 - 1) * this.tuningSettings.pitchHumanize) / 1200)
				: 1
		const pitchScale =
			basePitch * tuningRatio * 2 ** ((custom?.tuning ?? 0) / 12) * fineRatio * humanizeRatio
		const punch = custom?.punch ?? 0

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
			this.triggerKick(part, preset, at, velocity, scale, pitchScale, punch)
			return
		}
		if (part === "snare" || part === "snareElectric") {
			const base = this.kitVoice<SnareOptions>(part) ?? SNARE_PRESETS[part]
			const preset = applyVoiceParameters(part, base, custom)
			this.triggerSnare(part, preset, at, velocity, scale, pitchScale, punch)
			return
		}
		if (part === "hatClosed" || part === "hatOpen" || part === "hatPedal") {
			const base = this.kitVoice<HatVoiceOptions>(part) ?? HAT_VOICE_PRESETS[part]
			const preset = applyVoiceParameters(part, base, custom)
			this.triggerHat(part, preset, at, velocity, scale, pitchScale, punch)
			return
		}
		if (note === 56) {
			this.triggerCowbell(part, at, velocity, scale, pitchScale)
			return
		}
		this.recipes.trigger(
			part,
			at,
			velocity,
			scale,
			pitchScale,
			custom,
			this.kitVoice(part),
			punch,
			this.getBalance(part)
		)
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
		pitchScale: number,
		punch = 0
	): void {
		const dynamics = this.strikeDynamics(part, velocity, at)
		const length = Math.max(0.02, preset.length * scale)
		const endAt = at + length
		const attackMult = punch >= 0 ? 1 - punch * 0.6 : 1 + -punch * 4
		const punchBoost = 1 + Math.max(0, punch) * 0.3
		const effectiveAttack = Math.max(0.0002, preset.attack * attackMult * scale)
		const attackEndAt = at + Math.min(length, Math.max(0.0005, effectiveAttack))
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
		const toneAmt = 0.3 * this.tuningSettings.dynamicsAmount
		pitch.startRatio *=
			getVelocityTone(velocity, toneAmt) *
			dynamics.pitchAttack *
			(1 + Math.max(0, punch) * 0.2)

		const drive = preset.kickDrive ?? 1
		const buildDriveChain = (): AudioNode[] => {
			if (drive <= 1 || typeof this.context.createWaveShaper !== "function") {
				return []
			}
			const driveGain = this.context.createGain()
			driveGain.gain.setValueAtTime(drive * 0.75, at)
			const shaper = this.context.createWaveShaper()
			shaper.curve = SHARED_SATURATION_CURVE
			shaper.oversample = "2x"
			const trim = this.context.createGain()
			trim.gain.setValueAtTime(1 / Math.sqrt(drive), at)
			driveGain.connect(shaper)
			shaper.connect(trim)
			return [driveGain, shaper, trim]
		}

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
			{ ...pitch, startAt: at, attack: effectiveAttack, decay: preset.decay * scale }
		)
		const subPeak = positive(velocity * preset.subGain)
		const subSustain = positive(subPeak * preset.sustain)
		const subNodes = buildDriveChain()
		if (subNodes.length > 0) {
			sub.connect(subNodes[0])
		}
		this.voiceGroup([sub], subNodes, part, at, subPeak, length, (gain) => {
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
			velocity *
				preset.bodyGain *
				getVelocityTone(velocity, 0.4 * this.tuningSettings.dynamicsAmount) *
				dynamics.attackGain *
				punchBoost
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
		const bodyNodes = buildDriveChain()
		if (bodyNodes.length > 0) {
			body.connect(bodyNodes[0])
		}
		this.voiceGroup([body], bodyNodes, part, at, bodyPeak, bodyLength, (gain) => {
			gain.setValueAtTime(FLOOR, at)
			gain.exponentialRampToValueAtTime(bodyPeak, bodyAttackEndAt)
			gain.exponentialRampToValueAtTime(bodySustain, bodyDecayEndAt)
			gain.exponentialRampToValueAtTime(FLOOR, bodyEndAt)
		})

		// Optional beater click burst for realistic acoustic / 909 / metal kick transients.
		if (
			preset.clickLevel &&
			preset.clickLevel > 0 &&
			typeof this.context.createBufferSource === "function" &&
			typeof this.context.createBiquadFilter === "function"
		) {
			const nyquist = this.context.sampleRate * 0.45
			const clickTone = Math.min(
				nyquist,
				Math.max(200, (preset.clickTone ?? 3200) * Math.sqrt(pitchScale))
			)
			const clickSource = this.noiseSource()
			const clickBp = this.context.createBiquadFilter()
			clickBp.type = "bandpass"
			clickBp.frequency.setValueAtTime(clickTone, at)
			if (clickBp.Q) {
				clickBp.Q.setValueAtTime(1.6, at)
			}
			const clickHp = this.context.createBiquadFilter()
			clickHp.type = "highpass"
			clickHp.frequency.setValueAtTime(Math.min(nyquist, Math.max(120, clickTone * 0.28)), at)
			clickSource.connect(clickBp)
			clickBp.connect(clickHp)
			const clickLength = Math.max(0.015, (preset.clickLength ?? 0.016) * scale)
			const clickPeak = positive(
				velocity *
					preset.clickLevel *
					0.55 *
					getVelocityTone(velocity, 0.45 * this.tuningSettings.dynamicsAmount) *
					punchBoost
			)
			this.voiceGroup(
				[clickSource],
				[clickBp, clickHp],
				part,
				at,
				clickPeak,
				clickLength,
				(gain) => {
					gain.setValueAtTime(FLOOR, at)
					gain.linearRampToValueAtTime(clickPeak, at + 0.0005)
					gain.exponentialRampToValueAtTime(FLOOR, at + clickLength)
				}
			)
		}
	}

	private triggerSnare(
		part: string,
		preset: SnareOptions,
		at: number,
		velocity: number,
		scale: number,
		pitchScale: number,
		punch = 0
	): void {
		const dynamics = this.strikeDynamics(part, velocity, at)
		const brightness =
			getVelocityTone(velocity, 0.4 * this.tuningSettings.dynamicsAmount) *
			dynamics.brightness
		const nyquist = this.context.sampleRate * 0.45
		const safeHz = (hz: number) => Math.min(nyquist, Math.max(20, hz))
		const attackMult = punch >= 0 ? 1 - punch * 0.55 : 1 + -punch * 4
		const punchBoost = 1 + Math.max(0, punch) * 0.3
		const attack = Math.min(0.01, Math.max(0.0004, preset.attack * 0.35 * attackMult))
		const bite = Math.min(1, Math.max(0, preset.bite ?? 0))
		const wireTension = Math.min(1, Math.max(0, preset.wireTension ?? 0.5))
		const wireLength = Math.max(
			0.02,
			preset.length * scale * dynamics.wireDecay * (1.18 - wireTension * 0.36)
		)
		const endAt = at + wireLength
		const trim = preset.outputGain

		// Route all four snare layers (wires, crack, body, shell) into one summed crunch & presence stage.
		let snareDestination = this.throughStrip(part, this.destinationFor(part))
		const bus = this.getSnareBus(part)
		let balance = this.getBalance(part)
		if (bus) {
			if (bus.target !== snareDestination) {
				bus.balance.disconnect()
				bus.balance.connect(snareDestination)
				bus.target = snareDestination
			}
			const mix = Math.min(1, Math.max(0, preset.crunchMix))
			const driveAmt = Math.max(1, preset.drive)
			const wetMakeup = 1.15 / driveAmt ** 0.22
			bus.dry.gain.setValueAtTime((1 - mix) / HEADROOM, at)
			bus.wet.gain.setValueAtTime(mix * wetMakeup, at)
			bus.drive.gain.setValueAtTime(driveAmt * 1.45, at)
			bus.tone.frequency.setValueAtTime(safeHz(preset.crunchTone), at)
			bus.presence.frequency.setValueAtTime(
				safeHz((2800 + bite * 1200) * Math.sqrt(pitchScale)),
				at
			)
			if (bus.presence.gain) {
				bus.presence.gain.setValueAtTime(bite * 10, at)
			}
			bus.balance.gain.setValueAtTime(balance, at)
			balance = 1
			snareDestination = bus.input
		}

		const wireSource = this.noiseSource()
		const bandpass = this.context.createBiquadFilter()
		bandpass.type = "bandpass"
		const bpStart = safeHz(preset.bandpassStart * brightness * pitchScale)
		const bpEnd = safeHz(preset.bandpassEnd * brightness * pitchScale)
		const geometricMean = Math.sqrt(bpStart * bpEnd)
		if (bandpass.Q) {
			const baseQ =
				geometricMean / Math.max(1, Math.abs(preset.bandpassEnd - preset.bandpassStart))
			bandpass.Q.setValueAtTime(baseQ * (0.5 + wireTension), at)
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
			snareDestination,
			balance
		)

		const crackLength = Math.max(0.015, preset.crackLength * scale * dynamics.attackDecay)
		const crackEndAt = at + crackLength
		const crackSource = this.noiseSource()
		const crackFilter = this.context.createBiquadFilter()
		crackFilter.type = "bandpass"
		if (crackFilter.Q) {
			crackFilter.Q.setValueAtTime(preset.crackQ * (1 + bite * 0.6), at)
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
				getVelocityTone(velocity, 0.4 * this.tuningSettings.dynamicsAmount) ** 2 *
				dynamics.attackGain *
				punchBoost *
				(1 + bite * 0.45) *
				trim
		)
		this.voiceGroup(
			[crackSource],
			[crackFilter],
			part,
			at,
			crackPeak,
			crackLength,
			(gain) => {
				gain.setValueAtTime(FLOOR, at)
				gain.linearRampToValueAtTime(crackPeak, Math.min(crackEndAt, at + attack))
				gain.exponentialRampToValueAtTime(FLOOR, crackEndAt)
			},
			snareDestination,
			balance
		)

		const pitchResponse = 0.94 + Math.min(1.25, velocity) * 0.1
		const bodyLength = Math.max(0.02, preset.bodyLength * scale * dynamics.bodyDecay)
		const bodyEndAt = at + bodyLength
		const bodyOsc = this.context.createOscillator()
		bodyOsc.type = preset.type
		setStartFrequency(
			bodyOsc.frequency,
			safeHz(preset.triStart * pitchResponse * dynamics.pitchAttack * pitchScale),
			at
		)
		bodyOsc.frequency.exponentialRampToValueAtTime(
			safeHz(preset.triEnd * pitchResponse * pitchScale),
			Math.min(bodyEndAt, at + preset.bodyPitchDecay * scale)
		)
		const bodyPeak = positive(velocity * preset.bodyLevel * dynamics.bodyGain * trim)
		this.voiceGroup(
			[bodyOsc],
			[],
			part,
			at,
			bodyPeak,
			bodyLength,
			(gain) => {
				gain.setValueAtTime(FLOOR, at)
				gain.linearRampToValueAtTime(bodyPeak, Math.min(bodyEndAt, at + attack))
				gain.exponentialRampToValueAtTime(FLOOR, bodyEndAt)
			},
			snareDestination,
			balance
		)

		const shellLength = Math.max(0.02, preset.shellLength * scale * dynamics.ringDecay)
		const shellEndAt = at + shellLength
		const shellOsc = this.context.createOscillator()
		shellOsc.type = preset.shellType
		setStartFrequency(
			shellOsc.frequency,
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
		this.voiceGroup(
			[shellOsc],
			[],
			part,
			at,
			shellPeak,
			shellLength,
			(gain) => {
				gain.setValueAtTime(FLOOR, at)
				gain.linearRampToValueAtTime(shellPeak, Math.min(shellEndAt, at + attack))
				gain.exponentialRampToValueAtTime(FLOOR, shellEndAt)
			},
			snareDestination,
			balance
		)
	}

	private triggerHat(
		part: string,
		preset: HatVoiceOptions,
		at: number,
		velocity: number,
		scale: number,
		pitchScale: number,
		punch = 0
	): void {
		const dynamics = this.strikeDynamics(part, velocity, at)
		const brightness =
			getVelocityTone(velocity, 0.4 * this.tuningSettings.dynamicsAmount) *
			dynamics.brightness
		const nyquist = this.context.sampleRate * 0.45
		const safeHz = (hz: number) => Math.min(nyquist, Math.max(20, hz * brightness))
		const duration = Math.max(0.015, preset.length * scale * dynamics.wireDecay)
		const endAt = at + duration
		const attackMult = punch >= 0 ? 1 - punch * 0.5 : 1 + -punch * 4
		const attackAt = Math.min(endAt, at + Math.max(0.0005, preset.attack * attackMult * scale))
		const decayAt = Math.min(endAt, attackAt + Math.max(0.001, preset.decay * scale))
		const releaseAt = Math.max(decayAt, endAt - Math.max(0.001, preset.release * scale))
		const peak = positive(velocity * preset.metallicGain * dynamics.ringGain)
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

		const spread = preset.metalSpread ?? 1
		let centerRatio = 1
		if (spread !== 1 && preset.ratios.length > 0) {
			let logSum = 0
			for (const ratio of preset.ratios) {
				logSum += Math.log(ratio)
			}
			centerRatio = Math.exp(logSum / preset.ratios.length)
		}
		// Real clusters run free, so no two strikes catch the oscillators lined up the same way.
		const driftCents = HAT_DRIFT_CENTS * this.tuningSettings.dynamicsAmount
		const oscillators: OscillatorNode[] = []
		for (const ratio of preset.ratios) {
			const effectiveRatio =
				spread === 1 ? ratio : centerRatio * (ratio / centerRatio) ** spread
			const source = this.context.createOscillator()
			source.type = preset.type
			const drift = 2 ** (((Math.random() * 2 - 1) * driftCents) / 1200)
			setStartFrequency(
				source.frequency,
				Math.min(
					nyquist,
					Math.max(20, preset.fundamental * effectiveRatio * pitchScale * drift)
				),
				at
			)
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
			const noiseSource = this.noiseSource()
			const noiseHp = this.context.createBiquadFilter()
			noiseHp.type = "highpass"
			noiseHp.frequency.value = safeHz(preset.noiseHighpass ?? 4200)
			const noiseLp = this.context.createBiquadFilter()
			noiseLp.type = "lowpass"
			noiseLp.frequency.value = safeHz(preset.noiseLowpass ?? 11500)
			noiseSource.connect(noiseHp)
			noiseHp.connect(noiseLp)
			const noisePeak = positive(velocity * preset.noiseGain * dynamics.wireGain)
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
			this.kitVoice<CowbellVoiceOptions>(part) ?? COWBELL_VOICE,
			this.customVoices.get(part)
		)
		const duration = Math.max(0.02, voice.length * scale)
		const nyquist = this.context.sampleRate * 0.45
		const bandpass = this.context.createBiquadFilter()
		bandpass.type = "bandpass"
		if (bandpass.Q) {
			bandpass.Q.setValueAtTime(voice.bandpassQ ?? 1, at)
		}
		bandpass.frequency.setValueAtTime(Math.min(voice.bandpassStart, nyquist), at)
		bandpass.frequency.exponentialRampToValueAtTime(
			Math.min(voice.bandpassEnd, nyquist),
			at + Math.min(duration, 0.2 * scale)
		)
		const oscillators = [voice.startFrequency, voice.endFrequency].map((frequency) => {
			const source = this.context.createOscillator()
			source.type = "square"
			setStartFrequency(source.frequency, frequency * pitchScale, at)
			return source
		})
		const low = this.context.createGain()
		low.gain.value = voice.lowLevel ?? 1
		oscillators[0].connect(bandpass)
		oscillators[1].connect(low)
		low.connect(bandpass)
		const peak = positive(velocity * voice.outputGain)
		const { decay, sustain } = voice
		this.voiceGroup(
			oscillators,
			[low, bandpass],
			part,
			at,
			peak,
			duration,
			decay && sustain
				? (gain) => {
						gain.setValueAtTime(0, at)
						gain.linearRampToValueAtTime(peak, at + 0.001)
						gain.exponentialRampToValueAtTime(
							positive(peak * sustain),
							at + Math.min(duration * 0.9, 0.001 + decay * scale)
						)
						gain.exponentialRampToValueAtTime(FLOOR, at + duration)
					}
				: undefined
		)
	}

	/** Steady noise. `voiceGroup` starts looped sources at a random point, so hits differ. */
	private noiseSource(): AudioBufferSourceNode {
		const source = this.context.createBufferSource()
		source.buffer = this.noise
		source.loop = true
		return source
	}

	private voiceGroup(
		sources: AudioScheduledSourceNode[],
		nodes: AudioNode[],
		part: string,
		at: number,
		velocity: number,
		length: number,
		scheduleEnvelope?: EnvelopeScheduler,
		destination: AudioNode = this.throughStrip(part, this.destinationFor(part)),
		balance = this.getBalance(part)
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
		const fade = this.context.createGain()
		fade.gain.value = balance
		envelope.connect(fade)
		fade.connect(destination)
		const voice: PercussionVoice = {
			sources,
			fade,
			balance,
			nodes: [...nodes, envelope, fade],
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
			const { loop, buffer } = source as Partial<AudioBufferSourceNode>
			if (loop && buffer) {
				;(source as AudioBufferSourceNode).start(at, Math.random() * buffer.duration)
			} else {
				source.start(at)
			}
			source.stop(at + duration + 0.01)
		}
	}

	allNotesOff(): void {
		this.recipes.reset()
		for (const tracker of this.dynamics.values()) {
			tracker.reset()
		}
		const now = this.context.currentTime
		for (const voice of this.voices) {
			if (voice.startAt < now) {
				if (voice.stopAt > now) {
					this.fadeAndStopVoice(voice, now, CHOKE_RELEASE)
				}
				continue
			}
			voice.disposed = true
			for (const source of voice.sources) {
				source.stop()
				source.disconnect()
			}
			for (const node of voice.nodes) {
				node.disconnect()
			}
			this.voices.delete(voice)
		}
	}

	destroy(): void {
		this.allNotesOff()
		this.recipes.destroy()
		for (const node of this.characterNodes) {
			node.disconnect()
		}
		this.characterNodes = []
		for (const bus of this.snareBuses.values()) {
			for (const node of bus.nodes) {
				node.disconnect()
			}
		}
		this.snareBuses.clear()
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
		if (this.roomBus) {
			for (const node of this.roomBus.nodes) {
				node.disconnect()
			}
			this.roomBus = undefined
		}
		this.output.disconnect()
		this.level.disconnect()
		this.ceiling?.disconnect()
		this.input.disconnect()
		this.compressor.disconnect()
		this.makeup.disconnect()
		this.dry.disconnect()
		this.wet.disconnect()
	}
}