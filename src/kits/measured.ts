import { MEASURED_VOICES } from "./measured-voices.ts"

type Voice = Readonly<Record<string, unknown>>
type Voices = Readonly<Record<string, object>>

/**
 * Machines with no recordings of their own that share circuits or sounds with one that has.
 * `tune` and `length` move the kick and snare a little, the way two units differ.
 */
const RELATIVES: Readonly<Record<string, { like: string; tune: number; length: number }>> = {
	"727": { like: "707", tune: 1.03, length: 0.95 },
	"cr-68": { like: "cr-78", tune: 0.97, length: 1.05 },
	"cr-5000": { like: "cr-8000", tune: 1.03, length: 0.95 },
	"oberheim-dx": { like: "dmx", tune: 1.04, length: 0.85 },
	"sp-1200": { like: "sp-12", tune: 0.94, length: 1 }
}

/** Every setting that carries a drum's own pitch, by drum. */
const PITCHES: Readonly<Record<string, readonly string[]>> = {
	kick: ["triStart", "triEnd", "sineStart", "sineApex", "sineSustain", "sineEnd"],
	snare: ["triStart", "triEnd"],
	tom: ["triStart", "triEnd", "sineStart", "sineApex", "sineSustain", "sineEnd"],
	hand: ["frequency"],
	stick: ["octave", "bandpass"],
	cymbal: ["fundamental", "bandpass"]
}

/** The same drum at another pitch and length. */
function vary(voice: Voice, kind: keyof typeof PITCHES, tune: number, length: number): Voice {
	const result: Record<string, unknown> = { ...voice }
	const scale = (key: string, by: number) => {
		if (typeof result[key] === "number") {
			result[key] = result[key] * by
		}
	}
	for (const key of PITCHES[kind]) {
		scale(key, tune)
	}
	for (const key of ["length", "release", "bodyLength", "shellLength"]) {
		scale(key, length)
	}
	return result
}

/** Semitones between the six toms, counted from the low one. */
const TOM_STEPS = {
	tomFloorLow: -8,
	tomFloorHigh: -4,
	tomLow: 0,
	tomMid: 5,
	tomMidHigh: 7.5,
	tomHigh: 10
}

const tomPitch = (voice: Voice) =>
	Number(Number(voice.bodyLevel) >= Number(voice.shellLevel) ? voice.sineEnd : voice.triEnd)

/** Fills in the toms a machine lacks, tuned between and beyond the ones it has. */
function completeToms(voices: Readonly<Record<string, Voice>>): Record<string, Voice> {
	const known = Object.entries(TOM_STEPS)
		.filter(([part]) => voices[part])
		.map(([part, step]) => ({ step, voice: voices[part], pitch: tomPitch(voices[part]) }))
	const toms: Record<string, Voice> = {}
	if (known.length === 0) {
		return toms
	}
	for (const [part, step] of Object.entries(TOM_STEPS)) {
		if (voices[part]) {
			continue
		}
		const nearest = known.reduce((best, one) =>
			Math.abs(one.step - step) < Math.abs(best.step - step) ? one : best
		)
		const below = known.filter((one) => one.step < step).at(-1)
		const above = known.find((one) => one.step > step)
		const pitch =
			below && above
				? below.pitch *
					(above.pitch / below.pitch) ** ((step - below.step) / (above.step - below.step))
				: nearest.pitch * 2 ** ((step - nearest.step) / 12)
		const tune = pitch / nearest.pitch
		toms[part] = vary(nearest.voice, "tom", tune, tune ** -0.5)
	}
	return toms
}

/**
 * The drums of a kit that are known from recordings of its machine, along with the ones General
 * MIDI asks for and the machine lacks, made from their nearest neighbour.
 */
export function getMeasuredVoices(kit: string): Voices {
	const relative = RELATIVES[kit]
	const own = MEASURED_VOICES[kit] as Readonly<Record<string, Voice>> | undefined
	const shared = relative
		? (MEASURED_VOICES[relative.like] as Readonly<Record<string, Voice>> | undefined)
		: undefined
	const voices: Record<string, Voice> = { ...shared, ...own }
	if (relative && shared) {
		for (const kind of ["kick", "snare"] as const) {
			if (!own?.[kind] && voices[kind]) {
				voices[kind] = vary(voices[kind], kind, relative.tune, relative.length)
			}
		}
	}
	const derive = (
		part: string,
		from: string,
		kind: keyof typeof PITCHES,
		tune: number,
		length: number
	) => {
		if (voices[from] && !voices[part]) {
			voices[part] = vary(voices[from], kind, tune, length)
		}
	}
	derive("kickAcoustic", "kick", "kick", 0.94, 1.1)
	derive("snareElectric", "snare", "snare", 1.12, 0.9)
	derive("hatPedal", "hatClosed", "cymbal", 0.95, 1.25)
	derive("crash2", "crash", "cymbal", 1.08, 0.8)
	derive("ride2", "ride", "cymbal", 0.93, 1.15)
	derive("crossStick", "rimshot", "stick", 0.9, 1.15)
	derive("clack", "rimshot", "stick", 1.1, 0.9)
	derive("congaMute", "congaHigh", "hand", 1, 0.45)
	return { ...voices, ...completeToms(voices) }
}
