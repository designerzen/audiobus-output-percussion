import { readdir, readFile, writeFile } from "node:fs/promises"
import { availableParallelism } from "node:os"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { chromium } from "@playwright/test"
import { createServer } from "vite"

/**
 * Tunes the kits to recordings of the machines they are named after, and writes the settings to
 * `src/kits/measured-voices.ts`. Recordings are only measured, never copied into the package.
 *
 *   git clone --depth 1 https://github.com/ritchse/tidal-drum-machines
 *   pnpm match tidal-drum-machines/machines [kit] [kit/part ...]
 *
 * Run `pnpm levels` afterwards to put the drums back in balance.
 */

/**
 * The folder each kit is matched to. Drums use the first take in their folder unless a part names
 * another, by the start of its file name; `null` leaves the drum to the kit's own design.
 */
const SOURCES = {
	808: [
		"RolandTR808",
		{
			kick: "bd/BD5050",
			snare: "sd/SD5050",
			hatOpen: "oh/OH50",
			tomLow: "lt/LT50",
			tomMid: "mt/MT50",
			tomHigh: "ht/HT50",
			crash: "cr/CY5050",
			clap: "cp/cp2",
			congaMute: "perc/HC50",
			congaHigh: "perc/MC50",
			congaLow: "perc/LC50",
			claves: "perc/CL",
			maracas: "sh/MA",
			cabasa: null
		}
	],
	909: [
		"RolandTR909",
		{
			kick: "bd/Bassdrum-04",
			snare: "sd/sd10",
			clap: "cp/cp01",
			hatClosed: "hh/hh02",
			hatOpen: "oh/oh03",
			tomLow: "lt/lt04",
			tomMid: "mt/mt04",
			tomHigh: "ht/ht06",
			ride: "rd/Ride",
			crash: "cr/Crash",
			rimshot: "rim/rs01"
		}
	],
	707: ["RolandTR707"],
	"tr-606": ["RolandTR606"],
	"tr-626": ["RolandTR626", { snare: "sd/Snaredrum-03", kick: "bd/Bassdrum-02" }],
	"tr-505": ["RolandTR505"],
	"cr-78": ["RolandCompurhythm78", { claves: "perc/Woodblock-01", woodblockLow: null }],
	"cr-8000": ["RolandCompurhythm8000"],
	"r-8": ["RolandR8", { tomLow: "lt/Tom L-02", tomMid: "mt/Tom M-02", tomHigh: "ht/Tom H-02" }],
	"dr-55": ["BossDR55", { snare: "sd/Snaredrum-03" }],
	"dr-110": ["BossDR110"],
	"dr-660": [
		"BossDR660",
		{
			kick: "bd/DanceK",
			snare: "sd/AttackS",
			hatClosed: "hh/RealCH",
			hatPedal: "hh/RealPH",
			hatOpen: "oh/RealOH",
			clap: "cp/808Clap",
			crash: "cr/CrachC1",
			crash2: "cr/CrachC2",
			china: "cr/ChinaC",
			splash: "rd/SplshC",
			ride: "rd/RideC",
			rimshot: "rim/HalStk",
			cowbell: "cb/Cowbell",
			tomLow: "lt/Dry T4",
			tomMid: "mt/Dry T2",
			tomHigh: "ht/Dry T1",
			cabasa: "sh/CabaDn",
			tambourine: "tb/Tambrn",
			claves: "perc/808Clv",
			maracas: "perc/808Marc"
		}
	],
	"lm-1": ["LinnLM1", { kick: "bd/LM-1_BD_2", tomMid: null }],
	linn: ["LinnLM2", { snare: "sd/LM-2_SD_4", hatOpen: "oh/LM-2_OPEN_HH_TL" }],
	"linn-9000": ["Linn9000", { tomLow: "lt/Tom-05", ride: "rd/Ping", crash: "cr/Crash-02" }],
	mpc60: ["AkaiMPC60", { snare: "sd/Snare 2", bongoHigh: null }],
	dmx: ["OberheimDMX", { kick: "bd/Bassdrum-02" }],
	drumulator: ["EmuDrumulator"],
	"sp-12": [
		"EmuSP12",
		{
			kick: "bd/Bassdrum-08",
			snare: "sd/Snaredrum-03",
			tomLow: "lt/Tom L-01",
			tomMid: "mt/Tom M-01",
			tomHigh: "ht/Tom H-02"
		}
	],
	drumtraks: ["SequentialCircuitsDrumtracks"],
	"sequential-tom": ["SequentialCircuitsTom"],
	minipops: [
		"KorgMinipops",
		{ kick: "bd/Bassdrum-02", snare: "sd/Snaredrum-04", woodblockHigh: "misc/Woodblock-01" }
	],
	"kpr-77": ["KorgKPR77"],
	"ddm-110": ["KorgDDM110", { tomHigh: "ht/Tom H", tomLow: "lt/Tom L" }],
	rx5: ["YamahaRX5", { snare: "sd/Snaredrum-02", kick: "bd/Bassdrum-02" }],
	ry30: [
		"YamahaRY30",
		{
			tomLow: "lt/Tom L-01",
			tomMid: "mt/Tom M-03",
			tomHigh: "ht/Tom H-03",
			hatOpen: "oh/Hat Open-02",
			triangleOpen: null
		}
	],
	"sds-v": [
		"SimmonsSDS5",
		{
			kick: "bd/Bassdrum-11",
			snare: "sd/Snaredrum-07",
			tomLow: "lt/Tom-08",
			tomMid: "mt/Tom-09",
			tomHigh: "mt/Tom-06"
		}
	],
	"rz-1": ["CasioRZ1", { hatOpen: "rd/Hat Open", ride: "rd/Ride" }],
	"sk-1": ["CasioSK1", { tomHigh: null, tomMid: "mt/Tom L" }],
	"vl-1": ["CasioVL1"],
	"hr-16": ["AlesisHR16"],
	"sr-16": ["AlesisSR16", { kick: "bd/Bassdrum-02", hatOpen: "oh/Hat Open-01" }],
	"rhythm-ace": ["RhythmAce", { kick: "bd/Bassdrum-02", claves: "perc/Clave" }],
	727: ["RolandTR727", { cuicaOpen: null }],
	"dr-220": ["BossDR220"],
	"dr-550": ["BossDR550", { snare: "sd/Snaredrum-03" }],
	xr10: ["AkaiXR10", { tomLow: "lt/Tom L-01", snare: "sd/Snaredrum-02" }],
	"kr-55": ["KorgKR55", { congaLow: "perc/Conga" }],
	rx21: ["YamahaRX21"],
	"sr-88": ["SoundmastersR88"]
}

/** Folders that hold a drum, or file names inside the shared percussion folder. */
const FOLDERS = {
	kick: "bd",
	snare: "sd",
	hatClosed: "hh",
	hatOpen: "oh",
	clap: "cp",
	rimshot: "rim",
	cowbell: "cb",
	tomLow: "lt",
	tomMid: "mt",
	tomHigh: "ht",
	crash: "cr",
	ride: "rd",
	tambourine: "tb"
}
const NAMES = {
	hatPedal: ["hh", /pedal/i],
	cabasa: ["sh", /cabasa|shaker/i],
	maracas: ["sh", /maracas/i],
	claves: ["perc", /clave/i],
	woodblockHigh: ["perc", /wood ?block.?(h|01|$)/i],
	woodblockLow: ["perc", /wood ?block.?(l$|02)/i],
	congaMute: ["perc", /conga.?(s$|m$)/i],
	congaHigh: ["perc", /conga.?(h|01)/i],
	congaLow: ["perc", /conga.?(l$|02)/i],
	bongoHigh: ["perc", /bongo.?(h|2_|02)/i],
	bongoLow: ["perc", /bongo.?(l$|1_|01)/i],
	timbaleHigh: ["perc", /timbale.?h/i],
	timbaleLow: ["perc", /timbale.?l/i],
	agogoHigh: ["perc", /agogo.?h/i],
	agogoLow: ["perc", /agogo.?l/i]
}

const linear = (key, min, max) => ({ key, min, max })
const ratio = (key, min, max) => ({ key, min, max, log: true })

const HAT_CLUSTERS = [
	// The studio cluster, then the free-running oscillators of the TR-808 and the TR-606.
	{ ratios: [2, 3, 4.16, 5.43, 6.79, 8.21] },
	{ fundamental: 100, ratios: [2.05, 3.04, 3.7, 5.23, 5.4, 8] },
	{ fundamental: 100, ratios: [2.45, 3.06, 3.65, 4.15, 4.37, 6.19] }
]
const HAT = {
	starts: HAT_CLUSTERS.map((cluster) => ({ type: "square", ...cluster })),
	dimensions: [
		ratio("length", 0.02, 1.4),
		ratio("fundamental", 24, 120),
		linear("metallicGain", 0, 0.5),
		linear("noiseGain", 0, 0.3),
		ratio("noiseHighpass", 150, 12000),
		ratio("noiseLowpass", 3000, 19000),
		ratio("bandpass", 2000, 16000),
		ratio("bandpassQ", 0.15, 5),
		ratio("highpass", 1000, 12000),
		ratio("lowpass", 3000, 20000),
		ratio("lowpassEnd", 2000, 20000),
		ratio("decay", 0.004, 0.5),
		linear("sustain", 0.02, 1),
		linear("releaseShare", 0.1, 1)
	],
	seconds: 1.1
}
const TOM = {
	starts: [{ pitchStartRatio: 1, pitchEndRatio: 1 }],
	dimensions: [
		ratio("length", 0.08, 2.2),
		ratio("attack", 0.0002, 0.01),
		ratio("decay", 0.003, 0.3),
		linear("sustain", 0.05, 1),
		ratio("pitchDecay", 0.01, 0.6),
		ratio("triStart", 50, 700),
		ratio("triEnd", 35, 500),
		ratio("sineStart", 50, 700),
		ratio("sineApex", 50, 700),
		ratio("sineSustain", 40, 600),
		ratio("sineEnd", 35, 500),
		linear("shellLevel", 0, 1.5),
		linear("bodyLevel", 0, 1.5),
		linear("stickLevel", 0, 1.5),
		ratio("stickTone", 800, 8000),
		ratio("stickLength", 0.015, 0.7)
	],
	seconds: 0.9
}
const TIMBALE = {
	...TOM,
	starts: [
		...TOM.starts,
		{ ...TOM.starts[0], sineStart: 600, sineApex: 560, sineSustain: 530, sineEnd: 500 }
	]
}
const WOOD = {
	starts: [
		// The TR-808's rim shot, a single tone, and wood.
		{ octave: 1, ratios: [460, 1680], bandpass: 1600, bandpassQ: 0.5, highpass: 100 },
		{ octave: 1, ratios: [2200, 2300], bandpass: 2300, bandpassQ: 1, highpass: 300 },
		{ octave: 1, ratios: [1000, 1500], bandpass: 1500, bandpassQ: 0.5, highpass: 100 }
	],
	dimensions: [
		ratio("length", 0.015, 0.4),
		ratio("octave", 0.3, 4.5),
		ratio("second", 1.02, 6),
		ratio("bandpass", 200, 10000),
		ratio("bandpassQ", 0.1, 8),
		ratio("highpass", 20, 6000),
		linear("noiseLevel", 0, 6)
	],
	seconds: 0.35
}
const HAND = {
	// Machines tune these anywhere from a conga to a high bongo.
	starts: [{}, { frequency: 330 }, { frequency: 800 }],
	dimensions: [
		ratio("frequency", 60, 1100),
		linear("pitchBend", 0.8, 2.5),
		ratio("pitchBendTime", 0.002, 0.2),
		ratio("attack", 0.0005, 0.01),
		ratio("decay", 0.004, 0.3),
		linear("sustain", 0.02, 1),
		linear("overtoneLevel", 0, 1),
		linear("overtoneRatio", 1.05, 4),
		linear("noiseLevel", 0, 1.5),
		ratio("noiseFrequency", 300, 10000),
		ratio("noiseQ", 0.3, 4),
		ratio("length", 0.05, 1.2)
	],
	seconds: 0.6
}
const CYMBAL = {
	starts: [{ type: "square" }, { type: "triangle", metallicGain: 0.3 }],
	dimensions: [
		ratio("length", 0.3, 3),
		ratio("fundamental", 16, 170),
		linear("metallicGain", 0, 1),
		linear("noiseGain", 0, 0.6),
		ratio("noiseDecay", 0.03, 1.5),
		ratio("noiseHighpass", 100, 9000),
		ratio("noiseLowpass", 3000, 19000),
		ratio("bandpass", 1000, 14000),
		ratio("bandpassQ", 0.1, 3),
		ratio("highpass", 200, 9000),
		ratio("lowpass", 3000, 20000),
		ratio("decay", 0.02, 1),
		linear("sustain", 0.05, 1),
		linear("releaseShare", 0.2, 1)
	],
	seconds: 1.6,
	effort: 0.5
}
const SHAKER = {
	starts: [{}],
	dimensions: [
		ratio("length", 0.025, 0.4),
		ratio("attack", 0.001, 0.05),
		ratio("decay", 0.01, 0.12),
		ratio("release", 0.004, 0.2),
		linear("fineLevel", 0, 1.5),
		linear("coarseLevel", 0, 1.5),
		linear("bodyLevel", 0, 1),
		ratio("bandpass", 1000, 14000),
		ratio("bandpassQ", 0.2, 3),
		ratio("highpass", 300, 9000),
		ratio("lowpass", 4000, 19000),
		ratio("seedFrequency", 400, 8000),
		ratio("bodyFrequency", 100, 4000)
	],
	seconds: 0.4
}
const BELL = {
	starts: [{ fundamental: 1, ratios: [1000, 1500], waveforms: ["triangle", "triangle"] }],
	dimensions: [
		ratio("fundamental", 0.3, 3),
		ratio("second", 1.05, 5),
		ratio("bandpass", 400, 12000),
		ratio("q", 0.2, 12),
		ratio("length", 0.05, 0.9),
		ratio("decay", 0.004, 0.2),
		linear("sustain", 0.02, 1)
	],
	seconds: 0.6
}

const FAMILIES = {
	kick: {
		starts: [
			{ pitchStartRatio: 1, pitchEndRatio: 1 },
			// Three octaves up, for the blips toy keyboards call a bass drum.
			{ pitchStartRatio: 8, pitchEndRatio: 8 }
		],
		dimensions: [
			ratio("length", 0.05, 2.2),
			ratio("attack", 0.0002, 0.01),
			ratio("decay", 0.002, 0.3),
			linear("sustain", 0.03, 1),
			linear("releaseShare", 0.15, 1),
			ratio("pitchDecay", 0.01, 0.4),
			linear("subGain", 0.3, 1.2),
			linear("bodyGain", 0, 1.5),
			ratio("bodySustain", 0.02, 1),
			linear("bodyLengthRatio", 0.05, 1),
			ratio("triStart", 30, 450),
			ratio("triEnd", 20, 180),
			ratio("sineStart", 40, 400),
			ratio("sineApex", 40, 400),
			ratio("sineSustain", 30, 300),
			ratio("sineEnd", 25, 120),
			linear("clickLevel", 0, 1.5),
			ratio("clickTone", 800, 10000),
			ratio("clickLength", 0.015, 0.25),
			ratio("kickDrive", 1, 6)
		],
		seconds: 0.9
	},
	snare: {
		starts: [{ type: "triangle" }],
		dimensions: [
			ratio("length", 0.04, 1),
			ratio("attack", 0.0012, 0.02),
			ratio("bandpassStart", 400, 8000),
			ratio("bandpassEnd", 800, 12000),
			ratio("highpassStart", 200, 6000),
			ratio("highpassEnd", 100, 6000),
			ratio("triStart", 80, 500),
			ratio("triEnd", 50, 350),
			linear("bodyLevel", 0, 1.5),
			ratio("bodyLength", 0.02, 0.4),
			ratio("bodyPitchDecay", 0.01, 0.3),
			linear("shellLevel", 0, 1.5),
			linear("shellRatio", 1, 3.5),
			ratio("shellLength", 0.02, 0.4),
			linear("noiseLevel", 0, 1.5),
			linear("wireTension", 0, 1),
			linear("crackLevel", 0, 1.5),
			ratio("crackLength", 0.015, 0.12),
			ratio("crackFrequency", 1000, 10000),
			ratio("crackEnd", 500, 9000),
			ratio("crackQ", 0.3, 3),
			ratio("drive", 1, 8),
			linear("crunchMix", 0, 0.8),
			ratio("crunchTone", 1500, 16000)
		],
		seconds: 0.6
	},
	clap: {
		starts: [
			{ burstOffsets: [0, 0.012, 0.024, 0.036] },
			{ burstOffsets: [0, 0.01, 0.02], burstSpread: 1 }
		],
		dimensions: [
			ratio("length", 0.06, 0.8),
			ratio("bandpass", 400, 6000),
			ratio("bandpassQ", 0.15, 5),
			ratio("highpass", 40, 4000),
			linear("burstSpread", 0, 2),
			ratio("burstDecay", 0.002, 0.04),
			linear("burstFloor", 0.005, 1),
			linear("tailLevel", 0.02, 1)
		],
		seconds: 0.5
	},
	cowbell: {
		starts: [
			// The two oscillators of the TR-808, and the single mode most samples ring at.
			{ startFrequency: 820, endFrequency: 555, bandpassStart: 1500, bandpassEnd: 1000, lowLevel: 0.4 },
			{ startFrequency: 520, endFrequency: 480, bandpassStart: 700, bandpassEnd: 500, lowLevel: 0.2 }
		],
		dimensions: [
			ratio("startFrequency", 300, 2000),
			ratio("endFrequency", 200, 1500),
			ratio("bandpassStart", 300, 6000),
			ratio("bandpassEnd", 300, 6000),
			ratio("bandpassQ", 0.1, 6),
			ratio("length", 0.05, 0.9),
			linear("lowLevel", 0, 1),
			ratio("decay", 0.004, 0.1),
			linear("sustain", 0.05, 1)
		],
		seconds: 0.45
	},
	tambourine: {
		starts: [{ frequencies: [3100, 3980, 5150, 6800] }],
		dimensions: [
			ratio("length", 0.05, 0.6),
			ratio("tilt", 0.7, 1.9),
			linear("noiseLevel", 0, 1),
			ratio("noiseLengthRatio", 0.15, 1),
			ratio("bandpass", 1500, 14000),
			ratio("bandpassQ", 0.2, 6),
			ratio("highpass", 300, 8000)
		],
		seconds: 0.4
	}
}
const familyOf = (part) =>
	FAMILIES[part] ??
	(/^hat/.test(part)
		? HAT
		: /^timbale/.test(part)
			? TIMBALE
			: /^tom/.test(part)
				? TOM
				: /^(rimshot|claves|woodblock)/.test(part)
					? WOOD
					: /^(conga|bongo)/.test(part)
						? HAND
						: /^agogo/.test(part)
							? BELL
							: /^(cabasa|maracas)/.test(part)
								? SHAKER
								: CYMBAL)

const root = resolve(import.meta.dirname, "..")
const output = resolve(root, "src/kits/measured-voices.ts")
const [library, ...only] = process.argv.slice(2)
if (!library) {
	throw new Error("Say where the recordings are, for example tidal-drum-machines/machines")
}

/** Every drum there is a recording of. */
async function findJobs() {
	const jobs = []
	for (const [kit, [machine, picks = {}]] of Object.entries(SOURCES)) {
		const folders = await readdir(resolve(library, machine))
		const files = {}
		for (const folder of folders) {
			files[folder.split("-").at(-1)] = (await readdir(resolve(library, machine, folder)))
				.filter((file) => /\.wav$/i.test(file))
				.map((file) => ({ file, path: `${machine}/${folder}/${file}` }))
		}
		for (const part of new Set([...Object.keys(FOLDERS), ...Object.keys(NAMES), ...Object.keys(picks)])) {
			const pick = picks[part]
			let found
			if (pick) {
				const [folder, name] = pick.split("/")
				found = files[folder]?.find(({ file }) => file.startsWith(name))
				if (!found) {
					throw new Error(`${kit} has no recording called ${pick}`)
				}
			} else if (pick === undefined && FOLDERS[part]) {
				found = files[FOLDERS[part]]?.[0]
			} else if (pick === undefined && NAMES[part]) {
				const [folder, pattern] = NAMES[part]
				found = files[folder]?.find(({ file }) => pattern.test(file.replace(/\.wav$/i, "")))
			}
			if (found && (!only.length || only.includes(kit) || only.includes(`${kit}/${part}`))) {
				jobs.push({ kit, part, path: found.path })
			}
		}
	}
	return jobs
}

const jobs = await findJobs()
if (process.env.LIST) {
	for (const { kit, part, path } of jobs) {
		console.log(`${kit} ${part}: ${path}`)
	}
	process.exit()
}
const effort = Number(process.env.EFFORT ?? 1)
const server = await createServer({
	root,
	configFile: false,
	logLevel: "error",
	server: { host: "127.0.0.1", port: 0, hmr: false }
})
await server.listen()
const browser = await chromium.launch()
const address = `http://127.0.0.1:${server.httpServer.address().port}`

async function openMatcher() {
	// A context each, so the pages run on processors of their own.
	const page = await (await browser.newContext()).newPage()
	await page.route("**/recordings/**", async (route) => {
		const path = decodeURIComponent(new URL(route.request().url()).pathname)
		await route.fulfill({
			body: await readFile(resolve(library, path.replace("/recordings/", ""))),
			contentType: "audio/wav"
		})
	})
	await page.goto(`${address}/tests/rendered/index.html`)
	await page.evaluate(() => import("/scripts/match-kits-page.ts"))
	return page
}

/** Drums `pnpm levels` balances for each kit; the others keep the level of the design they replace. */
const { KIT_BALANCE_PARTS } = await server.ssrLoadModule("/src/level-trims.ts")
const LEVELS = {
	kick: ["subGain", "bodyGain", "clickLevel"],
	tom: ["shellLevel", "bodyLevel", "stickLevel"],
	timbale: ["shellLevel", "bodyLevel", "stickLevel"]
}
function level(part, voice, gain) {
	const limits = { subGain: 1.5, clickLevel: 1.5, bodyGain: 1.5 }
	if (KIT_BALANCE_PARTS.includes(part)) {
		return voice
	}
	const keys = Object.entries(LEVELS).find(([name]) => part.startsWith(name))?.[1]
	if (!keys) {
		return voice
	}
	const top = Math.min(...keys.map((key) => (limits[key] ?? 1.5) / Math.max(1e-6, voice[key])))
	const factor = Math.min(top, 10 ** (gain / 20))
	return {
		...voice,
		...Object.fromEntries(
			keys.map((key) => [key, Number((voice[key] * factor).toPrecision(3))])
		)
	}
}

const measured = structuredClone(
	(await import(pathToFileURL(output).href).catch(() => ({ MEASURED_VOICES: {} })))
		.MEASURED_VOICES
)
const key = (name) => (/^[a-z]\w*$/i.test(name) ? name : JSON.stringify(name))
const literal = (value) =>
	Array.isArray(value)
		? `[${value.map(literal).join(", ")}]`
		: value && typeof value === "object"
			? `{ ${Object.entries(value)
					.map(([name, inner]) => `${key(name)}: ${literal(inner)}`)
					.join(", ")} }`
			: JSON.stringify(value)
/** Kept up to date after every drum, so a run can be stopped. */
const save = async () => {
	const order = Object.keys(SOURCES).filter((kit) => measured[kit])
	const parts = [...Object.keys(FOLDERS), ...Object.keys(NAMES)]
	const place = (part) => (parts.indexOf(part) + parts.length + 1) % (parts.length + 1)
	const body = order
		.map((kit) => {
			const voices = Object.entries(measured[kit])
				.toSorted(([a], [b]) => place(a) - place(b))
				.map(([part, voice]) => `\t\t${part}: ${literal(voice)}`)
			return `\t${key(kit)}: {\n${voices.join(",\n")}\n\t}`
		})
		.join(",\n")
	await writeFile(
		output,
		`// Generated by \`pnpm match\` from recordings of the machines. Do not edit by hand.\n\n/** Settings that bring a kit's drums closest to the machine it is named after. */\nexport const MEASURED_VOICES: Readonly<Record<string, Readonly<Record<string, object>>>> = {\n${body}\n}\n`.replaceAll(
			"\n",
			"\r\n"
		)
	)
}

const report = []
let saving = Promise.resolve()
try {
	// Longest first, so no page is left finishing a cymbal alone.
	const queue = jobs.toSorted((a, b) => familyOf(b.part).seconds - familyOf(a.part).seconds)
	const workers = Math.min(queue.length, Math.max(1, availableParallelism() - 3))
	await Promise.all(
		Array.from({ length: workers }, async () => {
			const page = await openMatcher()
			for (let job = queue.shift(); job; job = queue.shift()) {
				const { kit, part, path } = job
				const family = familyOf(part)
				const url = `/recordings/${path.split("/").map(encodeURIComponent).join("/")}`
				const found = await page.evaluate(
					(request) => window.matcher.match(request),
					{
						url,
						kit,
						part,
						fixed: family.starts,
						dimensions: family.dimensions,
						generations: Math.round(
							(40 + family.dimensions.length * 5) * effort * (family.effort ?? 1)
						),
						seconds: family.seconds,
						bright: [HAT, CYMBAL, SHAKER, FAMILIES.tambourine].includes(family),
						tuned: /^(kick|tom|timbale|conga|bongo)/.test(part),
						seed: 1
					}
				)
				report.push({ ...job, ...found })
				console.log(
					`${report.length}/${jobs.length} ${kit} ${part}: ${found.before.toFixed(1)} -> ${found.after.toFixed(1)}`
				)
				// A second try only replaces an earlier match it improves on.
				if (measured[kit]?.[part] && found.after >= found.before) {
					continue
				}
				;(measured[kit] ??= {})[part] = level(part, found.voice, found.gain)
				await (saving = saving.then(save))
			}
		})
	)
	if (process.env.REPORT) {
		await writeFile(process.env.REPORT, JSON.stringify(report))
	}
	const mean = (name) => report.reduce((sum, one) => sum + one[name], 0) / report.length
	console.log(`Matched ${report.length} drums: ${mean("before").toFixed(1)} -> ${mean("after").toFixed(1)} dB apart.`)
} finally {
	await browser.close()
	await server.close()
}
