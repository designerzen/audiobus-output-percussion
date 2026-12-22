import { GENERAL_MIDI_PERCUSSION_NOTES } from "../percussion-note-map.ts"
import { getVoiceFamily, type VoiceFamily } from "../voice-parameters.ts"

export type DrumPadGroup = "core" | "toms" | "latin" | "fx"

export interface DrumPadDefinition {
	readonly part: string
	readonly name: string
	readonly note: number
	readonly group: DrumPadGroup
}

export const DRUM_PAD_GROUPS: ReadonlyArray<{ readonly id: DrumPadGroup; readonly label: string }> =
	[
		{ id: "core", label: "Kit" },
		{ id: "toms", label: "Drums" },
		{ id: "latin", label: "World" },
		{ id: "fx", label: "Effects" }
	]

const pads = (group: DrumPadGroup, names: Record<string, string>): DrumPadDefinition[] =>
	Object.entries(names).map(([part, name]) => ({
		part,
		name,
		note: GENERAL_MIDI_PERCUSSION_NOTES[part],
		group
	}))

export const CORE_DRUM_PADS: readonly DrumPadDefinition[] = pads("core", {
	kick: "Kick",
	snare: "Snare",
	hatClosed: "Closed hi-hat",
	hatOpen: "Open hi-hat",
	tomLow: "Low tom",
	tomHigh: "High tom",
	clap: "Clap",
	crash: "Crash",
	cowbell: "Cowbell",
	congaHigh: "High conga",
	congaLow: "Low conga",
	ride: "Ride"
})

/** Every voice the synth can play, each on exactly one pad. */
export const EXTENDED_DRUM_PADS: readonly DrumPadDefinition[] = [
	...CORE_DRUM_PADS,
	...pads("toms", {
		kickAcoustic: "Acoustic kick",
		snareElectric: "Electric snare",
		rimshot: "Rim shot",
		crossStick: "Cross stick",
		hatPedal: "Pedal hi-hat",
		tomFloorLow: "Low floor tom",
		tomFloorHigh: "High floor tom",
		tomMid: "Mid tom",
		tomMidHigh: "High-mid tom",
		crash2: "Crash 2",
		ride2: "Ride 2",
		rideBell: "Ride bell",
		splash: "Splash",
		china: "China"
	}),
	...pads("latin", {
		bongoHigh: "High bongo",
		bongoLow: "Low bongo",
		congaMute: "Mute conga",
		timbaleHigh: "High timbale",
		timbaleLow: "Low timbale",
		agogoHigh: "High agogo",
		agogoLow: "Low agogo",
		cabasa: "Cabasa",
		maracas: "Maracas",
		chekere: "Chekere",
		guiroShort: "Short guiro",
		guiroLong: "Long guiro",
		quijada: "Quijada",
		claves: "Claves",
		castanets: "Castanets",
		surdoMute: "Muted surdo",
		surdoOpen: "Open surdo",
		cuicaMute: "Muted cuica",
		cuicaOpen: "Open cuica"
	}),
	...pads("fx", {
		tambourine: "Tambourine",
		vibraslap: "Vibraslap",
		woodblockHigh: "High woodblock",
		woodblockLow: "Low woodblock",
		triangleMute: "Muted triangle",
		triangleOpen: "Open triangle",
		jingleBell: "Jingle bell",
		starChime: "Star chime",
		windChime: "Wind chime",
		whistleShort: "Short whistle",
		whistleLong: "Long whistle",
		fingerSnap: "Finger snap",
		clack: "Clack",
		syndrum: "Syndrum",
		laserTom: "Laser tom",
		metalHit: "Metal hit"
	})
]

const PADS_BY_PART = new Map(EXTENDED_DRUM_PADS.map((pad) => [pad.part, pad]))

export function getDrumPad(part: string): DrumPadDefinition | undefined {
	return PADS_BY_PART.get(part)
}

const FAMILY_HUES: Readonly<Record<VoiceFamily, number>> = {
	kick: 30,
	snare: 62,
	clap: 62,
	clack: 62,
	hat: 98,
	shaker: 98,
	tom: 150,
	hand: 150,
	friction: 150,
	cymbal: 215,
	bell: 215,
	triangle: 215,
	chime: 215,
	jingle: 215,
	cowbell: 262,
	scrape: 262,
	whistle: 325,
	electronic: 325
}

/** OKLCH hue that colours a drum everywhere it appears, shared by drums that sound related. */
export function getVoiceHue(part: string): number {
	const family = getVoiceFamily(part)
	return family ? FAMILY_HUES[family] : FAMILY_HUES.cowbell
}