import {
	DRUM_GROOVES,
	DRUM_STYLES,
	DrumBreakPlayer,
	getDrumPad,
	getKitTuningNote,
	getVoiceHue,
	type DrumGroove
} from "../index.ts"
import { getDrumGrid } from "../src/drum-feel.ts"
import { createButton, createSlider, make } from "../src/gui/gadgets.ts"
import { EVENT_VALUE_CHANGE } from "../src/gui/gui-events.ts"
import type { DemoKit } from "./kit.ts"

const FIRST_GROOVE = "funky-drummer"
const LOOKAHEAD = 0.12
const TICK_MS = 25
/** Groove lanes named after a family rather than a pad. */
const LANE_VOICES: Readonly<Record<string, string>> = { hat: "hatClosed" }

const sentence = (id: string) => {
	const text = id.replaceAll("-", " ")
	return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Named by musical style, plus any words the pattern's own name adds. */
const getTitle = (id: string) => {
	const style = DRUM_STYLES.find(({ groove }) => groove === id)?.title
	if (!style) {
		return sentence(id)
	}
	const extra = id.split("-").filter((word) => !style.toLowerCase().includes(word))
	return extra.some((word) => /[a-z]/.test(word)) ? `${style} (${extra.join(" ")})` : style
}

/** Every groove once. */
const GROOVES = Object.keys(DRUM_GROOVES)
	.map((id) => ({ id, title: getTitle(id) }))
	.sort((a, b) => a.title.localeCompare(b.title))

const getLanes = (groove: DrumGroove) =>
	Object.entries(groove).filter(
		(entry): entry is [string, readonly number[]] =>
			(entry[0] in LANE_VOICES || Boolean(getDrumPad(entry[0]))) &&
			Array.isArray(entry[1]) &&
			(entry[1] as readonly number[]).some((velocity) => velocity > 0)
	)

function createGroovePicker(change: (id: string) => void): HTMLElement {
	void import("accessible-gadgets/src/components/combobox")
	const input = make("input")
	input.placeholder = "Search grooves"
	const label = make("ui-combobox-label", "", make("label", "", "Groove"))
	label.setAttribute("as-child", "")
	const open = make("button")
	open.type = "button"
	open.setAttribute("aria-label", "Show every groove")
	const row = make(
		"div",
		"combobox-row",
		make("ui-combobox-input", "", input),
		make("ui-combobox-trigger", "", open)
	)
	const list = make(
		"ui-combobox-list",
		"",
		...GROOVES.map(({ id, title }) => {
			const tick = make("ui-combobox-item-indicator", "", "✓")
			tick.setAttribute("aria-hidden", "true")
			const item = make("ui-combobox-item", "", make("span", "", title), tick)
			item.setAttribute("value", id)
			item.setAttribute("label", title)
			return item
		})
	)
	const control = make(
		"ui-combobox",
		"",
		label,
		row,
		make(
			"ui-combobox-content",
			"",
			make("ui-combobox-empty", "", "No groove has that name."),
			list
		)
	)
	control.setAttribute("default-value", FIRST_GROOVE)
	control.addEventListener(EVENT_VALUE_CHANGE, (event) => {
		const { value } = (event as CustomEvent<{ value: unknown }>).detail
		if (typeof value === "string" && value in DRUM_GROOVES) {
			change(value)
		}
	})
	const status = make("p", "sr-only")
	status.dataset.feedback = ""
	status.setAttribute("role", "status")
	return make("ag-combobox", "", control, status)
}

/** Plays the groove library through the kit and shows each pattern as lanes and steps. */
export function createGroovePlayer(kit: DemoKit) {
	const { context, synth, options } = kit
	const { signal } = new AbortController()
	const player = new DrumBreakPlayer()
	const settings = { bpm: 104, feel: 1, swing: 0 }
	let groove = DRUM_GROOVES[FIRST_GROOVE]
	let timer: ReturnType<typeof setInterval> | undefined
	let step = 0
	let nextStepAt = 0
	/** Steps already scheduled but not yet heard, so the playhead matches the sound. */
	let upcoming: Array<{ step: number; at: number }> = []
	let shownColumn: number | undefined

	const pattern = make("div", "pattern")
	const summary = make("p", "pattern-summary")
	const columns: HTMLElement[][] = []

	const showColumn = (column: number | undefined) => {
		for (const [index, on] of [
			[shownColumn, false],
			[column, true]
		] as const) {
			for (const cell of index === undefined ? [] : (columns[index] ?? [])) {
				cell.toggleAttribute("data-now", on)
			}
		}
		shownColumn = column
	}

	const drawPattern = () => {
		const lanes = getLanes(groove)
		const length = Math.max(...lanes.map(([, steps]) => steps.length))
		const { stepsPerBeat, stepsPerBar } = getDrumGrid(groove)
		const beat = Math.max(1, Math.round(stepsPerBeat))
		const [beats, unit] = groove.meter ?? [4, 4]
		showColumn(undefined)
		columns.length = 0
		pattern.style.setProperty("--steps", String(length))
		pattern.replaceChildren(
			...lanes.map(([lane, steps]) => {
				const voice = LANE_VOICES[lane] ?? lane
				const name = lane === "hat" ? "Hi-hat" : (getDrumPad(voice)?.name ?? lane)
				const row = make("div", "lane", make("span", "lane-name", name))
				row.style.setProperty("--ds-hue", String(getVoiceHue(voice)))
				for (let column = 0; column < length; column++) {
					const cell = make("span", "step")
					cell.style.setProperty("--hit", (steps[column % steps.length] / 255).toFixed(2))
					cell.toggleAttribute("data-beat", column % beat === 0)
					row.append(cell)
					;(columns[column] ??= []).push(cell)
				}
				return row
			})
		)
		const bars = Math.max(1, Math.round(length / stepsPerBar))
		summary.textContent = `${beats}/${unit} · ${bars} ${bars === 1 ? "bar" : "bars"} · ${lanes.length} drums`
	}

	const schedule = () => {
		const { stepsPerBeat } = getDrumGrid(groove)
		const stepDuration = 60 / settings.bpm / stepsPerBeat
		// A background tab can fall behind; carry on from now instead of rushing to catch up.
		nextStepAt = Math.max(nextStepAt, context.currentTime)
		while (nextStepAt < context.currentTime + LOOKAHEAD) {
			const hits = player.render(
				{ step, bpm: settings.bpm, triggerAt: nextStepAt, stepDuration },
				groove,
				{
					energy: 0.72,
					density: 0.7,
					tension: 0.4,
					fillChance: 0.35,
					chaos: 0.15,
					activityResponse: 0.35,
					rapidPercussion: true,
					tuningNote: getKitTuningNote(options.tuning),
					muteKick: false,
					muteSnare: false,
					muteHat: false,
					muteClap: false,
					feel: settings.feel,
					swing: settings.swing
				}
			)
			for (const hit of hits) {
				synth.trigger({ ...hit, lengthScale: (hit.lengthScale ?? 1) * options.decay })
			}
			upcoming.push({ step, at: nextStepAt })
			step++
			nextStepAt += stepDuration
		}
	}
	const followSound = () => {
		if (timer === undefined) {
			return
		}
		const heard = upcoming.filter(({ at }) => at <= context.currentTime).at(-1)
		if (heard) {
			upcoming = upcoming.filter(({ at }) => at > heard.at)
			showColumn(heard.step % columns.length)
		}
		requestAnimationFrame(followSound)
	}

	const stop = () => {
		clearInterval(timer)
		timer = undefined
		upcoming = []
		synth.allNotesOff()
		showColumn(undefined)
		play.textContent = "Play groove"
		fill.disabled = true
	}
	const start = async () => {
		play.disabled = true
		try {
			await kit.resume()
		} finally {
			play.disabled = false
		}
		player.reset()
		step = 0
		nextStepAt = context.currentTime + 0.03
		timer = setInterval(schedule, TICK_MS)
		schedule()
		requestAnimationFrame(followSound)
		play.textContent = "Stop groove"
		fill.disabled = false
	}
	const toggle = () => (timer === undefined ? void start() : stop())
	const play = createButton("Play groove", toggle, signal, "primary")
	const fill = createButton("Play a fill", () => player.requestFill(), signal)
	fill.disabled = true

	const createSetting = (
		label: string,
		key: keyof typeof settings,
		range: { min: number; max: number; step: number; unit: string; scale: number }
	) => {
		const { scale, ...rest } = range
		const initial = settings[key] * scale
		const slider = createSlider({
			label,
			value: initial,
			...rest,
			onInput: (value) => {
				settings[key] = value / scale
			},
			onReset() {
				settings[key] = initial / scale
				slider.set(initial)
			}
		})
		return slider.element
	}

	const picker = createGroovePicker((id) => {
		groove = DRUM_GROOVES[id]
		player.reset()
		step = 0
		upcoming = []
		drawPattern()
	})
	drawPattern()
	const patternView = make("div", "pattern-scroll", pattern)
	patternView.setAttribute("role", "img")
	patternView.setAttribute("aria-label", "Groove pattern: one row for each drum, one box a step")

	const element = make(
		"section",
		"groove ds-card",
		make(
			"div",
			"groove-controls",
			picker,
			createSetting("Tempo", "bpm", { min: 60, max: 190, step: 1, unit: "BPM", scale: 1 }),
			createSetting("Feel", "feel", { min: 0, max: 100, step: 5, unit: "%", scale: 100 }),
			createSetting("Swing", "swing", { min: 0, max: 45, step: 1, unit: "%", scale: 100 })
		),
		make("div", "ds-row", play, fill, summary),
		patternView
	)
	element.setAttribute("aria-label", "Groove")
	return { element, toggle }
}