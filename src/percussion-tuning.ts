const wrapPitchClass = (value: number): number => ((Math.round(value) % 12) + 12) % 12

const frequencyToNoteNumber = (frequency: number, referencePitch = 440): number =>
	69 + 12 * Math.log2(frequency / referencePitch)

export const NOTE_NAMES = [
	"C",
	"C♯",
	"D",
	"D♯",
	"E",
	"F",
	"F♯",
	"G",
	"G♯",
	"A",
	"A♯",
	"B"
] as const

export const REFERENCE_PITCH_STANDARDS = Object.freeze([
	{ hz: 415, label: "415 Hz · Baroque" },
	{ hz: 432, label: "432 Hz · Verdi" },
	{ hz: 440, label: "440 Hz · Concert" },
	{ hz: 442, label: "442 Hz · Orchestral" },
	{ hz: 444, label: "444 Hz · Bright" }
])

export interface TuningTemperament {
	readonly id: TuningTemperamentId
	readonly title: string
	readonly description: string
	/** Scale steps in cents from the root, ascending within one period. */
	readonly cents: readonly number[]
	/** Repeat interval in cents (1200 for an octave, 1901.955 for Bohlen-Pierce tritave). */
	readonly periodCents: number
}

export const TUNING_TEMPERAMENTS = Object.freeze([
	{
		id: "equal",
		title: "12-TET (Equal)",
		description: "Standard twelve-tone equal temperament.",
		cents: [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100],
		periodCents: 1200
	},
	{
		id: "just",
		title: "5-Limit Just Intonation",
		description: "Pure 3:2 fifths and 5:4 thirds for resonant, beating-free toms and pitched kicks.",
		cents: [0, 111.73, 203.91, 315.64, 386.31, 498.04, 590.22, 701.96, 813.69, 884.36, 996.09, 1088.27],
		periodCents: 1200
	},
	{
		id: "pythagorean",
		title: "Pythagorean",
		description: "Stacked pure 3:2 fifths with bright major thirds and crisp leading intervals.",
		cents: [0, 90.22, 203.91, 294.13, 407.82, 498.04, 611.73, 701.96, 792.18, 905.87, 996.09, 1109.78],
		periodCents: 1200
	},
	{
		id: "meantone",
		title: "Quarter-Comma Meantone",
		description: "Warm Renaissance temperament with sweet, pure major thirds.",
		cents: [0, 76.05, 193.16, 310.26, 386.31, 503.42, 579.47, 696.58, 772.63, 889.74, 1006.84, 1082.89],
		periodCents: 1200
	},
	{
		id: "werckmeister",
		title: "Werckmeister III",
		description: "Baroque well-temperament giving each key its own subtle colour.",
		cents: [0, 90.22, 192.18, 294.13, 390.22, 498.04, 588.27, 696.09, 792.18, 888.27, 996.09, 1092.18],
		periodCents: 1200
	},
	{
		id: "harmonic",
		title: "Harmonic Series",
		description: "Natural overtone ratios (9:8, 5:4, 11:8, 3:2, 13:8, 7:4) ideal for acoustic shells.",
		cents: [0, 104.96, 203.91, 297.51, 386.31, 470.78, 551.32, 701.96, 840.53, 905.87, 968.83, 1088.27],
		periodCents: 1200
	},
	{
		id: "pelog",
		title: "Javanese Pelog",
		description: "Seven-tone gamelan metallophone scale with shimmering asymmetric steps.",
		cents: [0, 120, 270, 540, 670, 785, 940],
		periodCents: 1200
	},
	{
		id: "slendro",
		title: "Javanese Slendro",
		description: "Five-tone gamelan tuning with wide, floating intervals across bells and toms.",
		cents: [0, 240, 480, 720, 960],
		periodCents: 1200
	},
	{
		id: "bohlen-pierce",
		title: "Bohlen-Pierce (Tritave)",
		description: "Thirteen equal steps across a 3:1 tritave for alien metallic and electronic kits.",
		cents: Array.from({ length: 13 }, (_, index) => (index * 1901.955) / 13),
		periodCents: 1901.955
	}
] as const)

export type TuningTemperamentId = (typeof TUNING_TEMPERAMENTS)[number]["id"]

const TEMPERAMENTS_BY_ID = new Map<string, TuningTemperament>(
	TUNING_TEMPERAMENTS.map((temperament) => [temperament.id, temperament])
)

export function isTuningTemperamentId(value: unknown): value is TuningTemperamentId {
	return typeof value === "string" && TEMPERAMENTS_BY_ID.has(value)
}

export function getTuningTemperament(id: string = "equal"): TuningTemperament {
	return TEMPERAMENTS_BY_ID.get(id) ?? TUNING_TEMPERAMENTS[0]
}

export interface KitTuningPreset {
	readonly id: KitTuningPresetId
	readonly title: string
	readonly description: string
	/** Optional semitone offsets applied per drum part (or family group key). */
	readonly partOffsets: Readonly<Record<string, number>>
	/** Optional target pitch-class offsets from the root key (0..11) for pitched parts. */
	readonly harmonicTargets?: Readonly<Record<string, number>>
}

export const KIT_TUNING_PRESETS = Object.freeze([
	{
		id: "natural",
		title: "Kit Native",
		description: "Each drum stays at the kit's original pitch and relationships.",
		partOffsets: {}
	},
	{
		id: "rock-fifths",
		title: "Rock & Pop (Fifths)",
		description: "Punchy tonic kick, snare a fifth up, toms descending in fourths and fifths.",
		partOffsets: {
			kick: 0,
			kickAcoustic: 0,
			snare: 1,
			snareElectric: 1.5,
			tomFloorLow: -2,
			tomFloorHigh: 0,
			tomLow: 1,
			tomMid: 2,
			tomMidHigh: 3,
			tomHigh: 4
		},
		harmonicTargets: {
			kick: 0,
			kickAcoustic: 0,
			snare: 7,
			snareElectric: 7,
			tomFloorLow: 0,
			tomFloorHigh: 5,
			tomLow: 7,
			tomMid: 0,
			tomMidHigh: 5,
			tomHigh: 7,
			cowbell: 7
		}
	},
	{
		id: "jazz-bebop",
		title: "Jazz / Bebop (High & Open)",
		description: "Resonant high-tuned bop kick, crisp high snare, melodic singing toms.",
		partOffsets: {
			kick: 5,
			kickAcoustic: 5.5,
			snare: 4,
			snareElectric: 4,
			tomFloorLow: 3,
			tomFloorHigh: 4,
			tomLow: 5,
			tomMid: 6,
			tomMidHigh: 7,
			tomHigh: 8,
			hatClosed: 1.5,
			hatOpen: 1.5,
			ride: 1,
			rideBell: 2
		},
		harmonicTargets: {
			kick: 0,
			kickAcoustic: 0,
			snare: 9,
			tomFloorLow: 2,
			tomFloorHigh: 5,
			tomLow: 9,
			tomMid: 0,
			tomMidHigh: 4,
			tomHigh: 7
		}
	},
	{
		id: "boomy-808",
		title: "Sub / 808 Trap",
		description: "Deep sub-octave kick locked to the root, snappy high hats, pitched minor-pentatonic toms.",
		partOffsets: {
			kick: -3,
			kickAcoustic: -4,
			snare: 2,
			snareElectric: 3,
			clap: 1.5,
			hatClosed: 2,
			hatOpen: 2,
			tomFloorLow: -4,
			tomFloorHigh: -2,
			tomLow: 0,
			tomMid: 2,
			tomMidHigh: 4,
			tomHigh: 6
		},
		harmonicTargets: {
			kick: 0,
			kickAcoustic: 0,
			snare: 7,
			tomFloorLow: 0,
			tomFloorHigh: 3,
			tomLow: 5,
			tomMid: 7,
			tomMidHigh: 10,
			tomHigh: 0
		}
	},
	{
		id: "funk-tight",
		title: "Tight Funk Pocket",
		description: "Focused mid-punch kick, cracking high piccolo snare, dry snappy toms.",
		partOffsets: {
			kick: 2,
			kickAcoustic: 1.5,
			snare: 5,
			snareElectric: 5.5,
			rimshot: 3,
			crossStick: 2,
			clap: 2,
			hatClosed: 1,
			tomFloorLow: 1,
			tomLow: 2,
			tomMid: 3.5,
			tomHigh: 5,
			cowbell: 2
		},
		harmonicTargets: {
			kick: 0,
			snare: 10,
			tomLow: 5,
			tomMid: 7,
			tomHigh: 0,
			cowbell: 7
		}
	},
	{
		id: "techno-industrial",
		title: "Techno / Industrial",
		description: "Aggressive low-mid kick with tritone and minor-second metallic tension.",
		partOffsets: {
			kick: -1.5,
			kickAcoustic: -2,
			snare: -2,
			snareElectric: -1,
			clap: -2.5,
			hatClosed: -2,
			hatOpen: -3,
			crash: -4,
			cowbell: -3,
			tomFloorLow: -5,
			tomLow: -3,
			tomMid: -1
		},
		harmonicTargets: {
			kick: 0,
			snare: 6,
			snareElectric: 1,
			tomFloorLow: 0,
			tomLow: 1,
			tomMid: 6,
			cowbell: 6
		}
	},
	{
		id: "orchestral-timpani",
		title: "Orchestral / Timpani",
		description: "Deep concert bass and toms tuned to I–IV–V–I harmonic intervals.",
		partOffsets: {
			kick: -2,
			kickAcoustic: -2.5,
			snare: 2,
			tomFloorLow: -3,
			tomFloorHigh: -1,
			tomLow: 0,
			tomMid: 2,
			tomMidHigh: 4,
			tomHigh: 5,
			triangleOpen: 0,
			triangleMute: 0,
			chimes: 0
		},
		harmonicTargets: {
			kick: 0,
			kickAcoustic: 0,
			snare: 7,
			tomFloorLow: 0,
			tomFloorHigh: 5,
			tomLow: 7,
			tomMid: 0,
			tomMidHigh: 4,
			tomHigh: 7,
			triangleOpen: 0,
			chimes: 0
		}
	},
	{
		id: "afro-latin",
		title: "Afro-Latin Percussion",
		description: "Congas, bongos, timbales and agogos tuned to classic fourth and fifth spreads.",
		partOffsets: {
			kick: 1,
			snare: 3,
			congaLow: -1,
			congaHigh: 2,
			congaMute: 2.5,
			bongoLow: 1,
			bongoHigh: 4,
			timbaleLow: 2,
			timbaleHigh: 5,
			agogoLow: 0,
			agogoHigh: 5,
			cowbell: 2,
			claves: 1
		},
		harmonicTargets: {
			kick: 0,
			congaLow: 0,
			congaHigh: 5,
			congaMute: 7,
			bongoLow: 5,
			bongoHigh: 0,
			timbaleLow: 7,
			timbaleHigh: 0,
			agogoLow: 0,
			agogoHigh: 5,
			cowbell: 7
		}
	},
	{
		id: "gamelan-metal",
		title: "Gamelan / Metallophone",
		description: "Bells, chimes, triangles and resonant shells shifted into bright bronze registers.",
		partOffsets: {
			kick: -3,
			snare: 3,
			cowbell: 4,
			agogoLow: 2,
			agogoHigh: 5,
			triangleOpen: 2,
			chimes: 3,
			rideBell: 4,
			tomFloorLow: 0,
			tomLow: 2.7,
			tomMid: 5.4,
			tomMidHigh: 6.7,
			tomHigh: 9.4
		},
		harmonicTargets: {
			kick: 0,
			tomFloorLow: 0,
			tomLow: 2,
			tomMid: 5,
			tomMidHigh: 7,
			tomHigh: 9,
			cowbell: 7,
			agogoLow: 2,
			agogoHigh: 7
		}
	},
	{
		id: "dub-steppers",
		title: "Dub / Steppers",
		description: "Heavy sub kick, high ringing timbale-snare and deep cavernous toms.",
		partOffsets: {
			kick: -2.5,
			kickAcoustic: -3,
			snare: 4.5,
			snareElectric: 5,
			rimshot: 4,
			crossStick: 3.5,
			tomFloorLow: -4,
			tomFloorHigh: -3,
			tomLow: -2,
			tomMid: -1,
			hatClosed: -1,
			hatOpen: -1.5
		},
		harmonicTargets: {
			kick: 0,
			snare: 7,
			rimshot: 0,
			tomFloorLow: 0,
			tomLow: 5,
			tomMid: 7
		}
	},
	{
		id: "dnb-breakbeat",
		title: "Jungle / Breakbeat (+3.5 st)",
		description: "Classic sped-up breakbeat tuning: tight high kick, snapping snare, crisp hats.",
		partOffsets: {
			kick: 3.5,
			kickAcoustic: 3,
			snare: 3.5,
			snareElectric: 4,
			hatClosed: 3,
			hatOpen: 3,
			hatPedal: 3,
			clap: 3,
			crash: 2.5,
			ride: 3,
			tomFloorLow: 3.5,
			tomFloorHigh: 3.5,
			tomLow: 3.5,
			tomMid: 3.5,
			tomMidHigh: 3.5,
			tomHigh: 3.5
		}
	},
	{
		id: "lofi-tape",
		title: "Lo-Fi Tape Varispeed (-2.5 st)",
		description: "Slowed-down tape machine pitch across the whole kit for warm dusty grooves.",
		partOffsets: {
			kick: -2.5,
			kickAcoustic: -2.5,
			snare: -2.5,
			snareElectric: -2.5,
			hatClosed: -3,
			hatOpen: -3,
			hatPedal: -2.5,
			clap: -2.5,
			rimshot: -2.5,
			crossStick: -2.5,
			crash: -3,
			ride: -2.5,
			tomFloorLow: -2.5,
			tomFloorHigh: -2.5,
			tomLow: -2.5,
			tomMid: -2.5,
			tomMidHigh: -2.5,
			tomHigh: -2.5,
			cowbell: -2.5
		}
	}
] as const)

export type KitTuningPresetId = (typeof KIT_TUNING_PRESETS)[number]["id"]

const KIT_TUNING_BY_ID = new Map<string, KitTuningPreset>(
	KIT_TUNING_PRESETS.map((preset) => [preset.id, preset])
)

export function isKitTuningPresetId(value: unknown): value is KitTuningPresetId {
	return typeof value === "string" && KIT_TUNING_BY_ID.has(value)
}

export function getKitTuningPreset(id: string = "natural"): KitTuningPreset {
	return KIT_TUNING_BY_ID.get(id) ?? KIT_TUNING_PRESETS[0]
}

/** Kit-wide musical tuning, temperament, concert pitch and expression settings. */
export interface PercussionTuningSettings {
	voicing: KitTuningPresetId
	/** Root pitch class (0 = C … 11 = B), or null for free / native kit tuning. */
	rootNote: number | null
	temperament: TuningTemperamentId
	/** Concert A4 reference pitch in Hz (415–466, default 440). */
	referencePitch: number
	/** Kit-wide fine detune in cents (-100 to +100, default 0). */
	detune: number
	/** Organic per-hit pitch variation in cents (0 to 50, default 0). */
	pitchHumanize: number
	/** Strength of velocity-to-tone and strike-position dynamics (0 to 1, default 1). */
	dynamicsAmount: number
}

export const DEFAULT_PERCUSSION_TUNING: Readonly<PercussionTuningSettings> = Object.freeze({
	voicing: "natural",
	rootNote: null,
	temperament: "equal",
	referencePitch: 440,
	detune: 0,
	pitchHumanize: 0,
	dynamicsAmount: 1
})

export function sanitizePercussionTuning(
	patch: Readonly<Partial<PercussionTuningSettings>>,
	current: Readonly<PercussionTuningSettings> = DEFAULT_PERCUSSION_TUNING
): PercussionTuningSettings {
	const next: PercussionTuningSettings = { ...current }
	if (isKitTuningPresetId(patch.voicing)) {
		next.voicing = patch.voicing
	}
	if ("rootNote" in patch) {
		if (patch.rootNote === null) {
			next.rootNote = null
		} else if (typeof patch.rootNote === "number" && Number.isFinite(patch.rootNote)) {
			next.rootNote = wrapPitchClass(patch.rootNote)
		}
	}
	if (isTuningTemperamentId(patch.temperament)) {
		next.temperament = patch.temperament
	}
	if (typeof patch.referencePitch === "number" && Number.isFinite(patch.referencePitch)) {
		next.referencePitch = Math.min(466, Math.max(415, patch.referencePitch))
	}
	if (typeof patch.detune === "number" && Number.isFinite(patch.detune)) {
		next.detune = Math.min(100, Math.max(-100, patch.detune))
	}
	if (typeof patch.pitchHumanize === "number" && Number.isFinite(patch.pitchHumanize)) {
		next.pitchHumanize = Math.min(50, Math.max(0, patch.pitchHumanize))
	}
	if (typeof patch.dynamicsAmount === "number" && Number.isFinite(patch.dynamicsAmount)) {
		next.dynamicsAmount = Math.min(1, Math.max(0, patch.dynamicsAmount))
	}
	return next
}

/**
 * Default musical intervals from the root key when a root key is chosen under "Kit Native"
 * voicing, so locking the kit to a song key tunes kick, snare, toms and pitched percussion
 * harmoniously without needing a separate voicing preset.
 */
const DEFAULT_HARMONIC_TARGETS: Readonly<Record<string, number>> = Object.freeze({
	kick: 0,
	kickAcoustic: 0,
	snare: 7,
	snareElectric: 7,
	tomFloorLow: 0,
	tomFloorHigh: 5,
	tomLow: 7,
	tomMid: 0,
	tomMidHigh: 5,
	tomHigh: 7,
	congaLow: 0,
	congaHigh: 5,
	congaMute: 7,
	bongoLow: 5,
	bongoHigh: 0,
	timbaleLow: 7,
	timbaleHigh: 0,
	surdoMute: 0,
	surdoOpen: 0,
	cowbell: 7,
	agogoLow: 0,
	agogoHigh: 5,
	triangleOpen: 0,
	triangleMute: 0,
	chimes: 0
})

/** Maps a semitone offset from a root onto the nearest step in the chosen temperament, in cents. */
export function getTemperamentOffsetCents(
	semitonesFromRoot: number,
	temperamentId: TuningTemperamentId
): number {
	const temperament = getTuningTemperament(temperamentId)
	const { cents, periodCents } = temperament
	const rawCents = semitonesFromRoot * 100
	const periods = Math.floor(rawCents / periodCents)
	const remainder = rawCents - periods * periodCents
	let bestCents = periods * periodCents + cents[0]
	let bestDistance = Math.abs(rawCents - bestCents)
	for (const step of cents) {
		for (const shift of [-periodCents, 0, periodCents]) {
			const candidate = periods * periodCents + step + shift
			const distance = Math.abs(rawCents - candidate)
			if (distance < bestDistance) {
				bestDistance = distance
				bestCents = candidate
			}
		}
	}
	// Also compare directly against the wrapped remainder for non-octave periods.
	void remainder
	return bestCents
}

/** Frequency in Hz of a MIDI note under the chosen temperament, root key and A4 reference. */
export function getTemperamentNoteFrequency(
	note: number,
	temperamentId: TuningTemperamentId = "equal",
	referencePitch = 440,
	rootNote = 0
): number {
	if (temperamentId === "equal") {
		return referencePitch * 2 ** ((note - 69) / 12)
	}
	// Anchor the root pitch class to equal-temperament A4 reference in the nearest octave to C4 (60).
	const rootMidi = 60 + wrapPitchClass(rootNote)
	const rootHz = referencePitch * 2 ** ((rootMidi - 69) / 12)
	const cents = getTemperamentOffsetCents(note - rootMidi, temperamentId)
	return rootHz * 2 ** (cents / 1200)
}

/** Smallest pitch multiplier (within ±6 semitones) that tunes `frequency` to `pitchClass`. */
export function getNearestPitchClassRatio(
	frequency: number,
	pitchClass: number,
	temperamentId: TuningTemperamentId = "equal",
	referencePitch = 440,
	rootNote = pitchClass
): number {
	if (!Number.isFinite(frequency) || frequency <= 0 || !Number.isFinite(pitchClass)) {
		return 1
	}
	const currentNote = frequencyToNoteNumber(frequency, referencePitch)
	const currentClass = wrapPitchClass(currentNote)
	let semitones = wrapPitchClass(pitchClass) - currentClass
	if (semitones > 6) {
		semitones -= 12
	}
	if (semitones < -6) {
		semitones += 12
	}
	const targetNote = Math.round(currentNote) + semitones
	const targetHz = getTemperamentNoteFrequency(
		targetNote,
		temperamentId,
		referencePitch,
		rootNote
	)
	return targetHz / frequency
}

/**
 * Total pitch multiplier contributed by kit tuning settings (A4 reference, fine detune,
 * kit voicing offsets, root key harmonic locking, and temperament quantization) for a part.
 * Returns `1` when all tuning settings are at their defaults.
 */
export function resolvePartTuningRatio(
	part: string,
	baseFrequency: number | undefined,
	settings: Readonly<PercussionTuningSettings>
): number {
	const { voicing, rootNote, temperament, referencePitch, detune } = settings
	const isDefault =
		voicing === "natural" &&
		rootNote === null &&
		temperament === "equal" &&
		referencePitch === 440 &&
		detune === 0
	if (isDefault) {
		return 1
	}
	const preset = getKitTuningPreset(voicing)
	let ratio = (referencePitch / 440) * 2 ** (detune / 1200)
	const voicingSemitones = preset.partOffsets[part] ?? 0
	if (voicingSemitones !== 0) {
		ratio *= 2 ** (voicingSemitones / 12)
	}
	if (baseFrequency !== undefined && baseFrequency > 0) {
		const shiftedHz = baseFrequency * ratio
		const harmonicOffset =
			rootNote !== null
				? (preset.harmonicTargets?.[part] ?? DEFAULT_HARMONIC_TARGETS[part])
				: undefined
		if (rootNote !== null && harmonicOffset !== undefined) {
			const targetClass = wrapPitchClass(rootNote + harmonicOffset)
			ratio *= getNearestPitchClassRatio(
				shiftedHz,
				targetClass,
				temperament,
				referencePitch,
				rootNote
			)
		} else if (temperament !== "equal") {
			// Quantize pitched drums to the nearest scale degree in the chosen temperament.
			const root = rootNote ?? 0
			const rootMidi = 60 + wrapPitchClass(root)
			const rootHz = referencePitch * 2 ** ((rootMidi - 69) / 12)
			const currentSemisFromRoot = 12 * Math.log2(shiftedHz / rootHz)
			const quantizedCents = getTemperamentOffsetCents(currentSemisFromRoot, temperament)
			const quantizedHz = rootHz * 2 ** (quantizedCents / 1200)
			ratio *= quantizedHz / shiftedHz
		}
	}
	return ratio
}

export function getKickTonicRatio(sineEnd: number, tonic?: number): number {
	return tonic !== undefined && Number.isFinite(tonic)
		? getNearestPitchClassRatio(sineEnd, tonic)
		: 1
}

/** Tunes the snare body to the fifth above the tonic, matching PhotoSYNTH's kit tuning. */
export function getSnareTonicRatio(triEnd: number, tonic?: number): number {
	if (tonic === undefined || !Number.isFinite(tonic)) {
		return 1
	}
	return getNearestPitchClassRatio(triEnd, wrapPitchClass(tonic + 7))
}

/** The `tuningNote` that plays the kit `semitones` away from its original tuning (a 42 Hz kick). */
export const getKitTuningNote = (semitones = 0): number => frequencyToNoteNumber(42) + semitones

export function tuneKickOptions<
	T extends {
		triStart: number
		triEnd: number
		sineStart: number
		sineApex: number
		sineSustain: number
		sineEnd: number
	}
>(options: T, tonic?: number): T {
	if (tonic === undefined || !Number.isFinite(tonic)) {
		return options
	}
	const ratio = getNearestPitchClassRatio(options.sineEnd, tonic)
	return {
		...options,
		triStart: options.triStart * ratio,
		triEnd: options.triEnd * ratio,
		sineStart: options.sineStart * ratio,
		sineApex: options.sineApex * ratio,
		sineSustain: options.sineSustain * ratio,
		sineEnd: options.sineEnd * ratio
	}
}

export function tuneSnareOptions<T extends { triStart: number; triEnd: number }>(
	options: T,
	tonic?: number
): T {
	if (tonic === undefined || !Number.isFinite(tonic)) {
		return options
	}
	const fifth = wrapPitchClass(tonic + 7)
	const ratio = getNearestPitchClassRatio(options.triEnd, fifth)
	return {
		...options,
		triStart: options.triStart * ratio,
		triEnd: options.triEnd * ratio
	}
}

export function tuneCowbellOptions<
	T extends { fundamental: number; ratios: readonly number[]; tuningSemitones?: number }
>(options: T, tonic?: number): T {
	if (tonic === undefined || !Number.isFinite(tonic)) {
		return options
	}
	const target = wrapPitchClass(tonic + (options.tuningSemitones ?? 0))
	const firstPartial = options.fundamental * options.ratios[0]
	const ratio = getNearestPitchClassRatio(firstPartial, target)
	return {
		...options,
		ratios: options.ratios.map((partial) => partial * ratio)
	}
}
