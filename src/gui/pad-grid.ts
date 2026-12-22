import type { DrumPanel, DrumStudio } from "./drum-kit-gui.ts"
import { getVoiceHue, type DrumPadDefinition } from "./drum-pads.ts"
import { make } from "./gadgets.ts"
import { EVENT_CLICK, EVENT_KEY_DOWN, EVENT_POINTER_DOWN } from "./gui-events.ts"
import { createWaveform, type VoiceWaveform } from "./voice-preview.ts"

const FLASH_MS = 110
const KEY_VELOCITY = 100
const SOFTEST = 30
/** Browsers report exactly these when the device cannot measure pressure. */
const UNMEASURED_PRESSURES = [0, 0.5, 1]

interface Pad {
	button: HTMLButtonElement
	flags: HTMLElement
	setWaveform(waveform: VoiceWaveform): void
	timer?: ReturnType<typeof setTimeout>
}

export interface PadGrid extends DrumPanel {
	show(pads: readonly DrumPadDefinition[]): void
	flash(part: string, velocity: number): void
	setWaveform(part: string, waveform: VoiceWaveform): void
	dispose(): void
}

/** Real pressure where the hardware measures it, otherwise how far down the pad it was struck. */
function strikeVelocity(event: PointerEvent, pad: HTMLElement): number {
	const { top, height } = pad.getBoundingClientRect()
	const pressed = event.pointerType !== "mouse" && event.pressure > 0
	if (pressed && (height === 0 || !UNMEASURED_PRESSURES.includes(event.pressure))) {
		return event.pressure * 127
	}
	if (height === 0) {
		return KEY_VELOCITY
	}
	const depth = Math.min(1, Math.max(0, (event.clientY - top) / height))
	return SOFTEST + depth * (127 - SOFTEST)
}

const createFlag = (text: string, name: string, label: string) => {
	const flag = make("span", "ds-flag", text)
	flag.dataset.flag = name
	flag.setAttribute("role", "img")
	flag.setAttribute("aria-label", label)
	return flag
}

export function createPadGrid(studio: DrumStudio): PadGrid {
	const { host, signal } = studio
	const pads = new Map<string, Pad>()
	const element = make("div", "ds-pad-grid")
	element.setAttribute("role", "group")
	element.setAttribute("aria-label", "Pads. Use the arrow keys to move between them.")

	const strike = (part: string, velocity: number) => {
		studio.select(part)
		studio.play(part, velocity)
	}

	const createPad = ({ part, name, note, group }: DrumPadDefinition, index: number) => {
		const waveform = createWaveform("ds-pad-wave")
		const flags = make("span", "ds-pad-flags")
		const foot = make("span", "ds-pad-foot", make("span", "", String(note)), flags)
		const key = group === "core" ? host.padKeys?.[index] : undefined
		if (key) {
			foot.append(make("kbd", "", key.toUpperCase()))
		}
		const button = make(
			"button",
			"ds-pad",
			waveform.element,
			make("span", "ds-pad-name", name),
			foot
		)
		button.type = "button"
		button.title = `${name} (MIDI ${note})`
		button.dataset.part = part
		button.dataset.hue = ""
		button.style.setProperty("--ds-hue", String(getVoiceHue(part)))
		button.addEventListener(
			EVENT_POINTER_DOWN,
			(event) => {
				if (event.button === 0) {
					// Stops text selection and dragging, which also stops focus, so focus by hand.
					event.preventDefault()
					button.focus({ preventScroll: true })
					strike(part, strikeVelocity(event, button))
				}
			},
			{ signal }
		)
		button.addEventListener(
			EVENT_CLICK,
			(event) => {
				// Pointers already played on the way down; this is the keyboard or a screen reader.
				if (event.detail === 0) {
					strike(part, KEY_VELOCITY)
				}
			},
			{ signal }
		)
		pads.set(part, { button, flags, setWaveform: waveform.set })
		return button
	}

	/** One pad is in the tab order; the arrow keys reach the rest. */
	const setTabStop = (part: string) => {
		const stop = pads.has(part) ? part : pads.keys().next().value
		for (const [id, { button }] of pads) {
			button.tabIndex = id === stop ? 0 : -1
		}
	}

	element.addEventListener(
		EVENT_KEY_DOWN,
		(event) => {
			const buttons = [...pads.values()].map(({ button }) => button)
			const from = buttons.indexOf(document.activeElement as HTMLButtonElement)
			if (from < 0 || event.ctrlKey || event.metaKey || event.altKey) {
				return
			}
			const firstRow = buttons[0].offsetTop
			const columns = buttons.filter(({ offsetTop }) => offsetTop === firstRow).length
			const moves: Readonly<Record<string, number>> = {
				ArrowLeft: from - 1,
				ArrowRight: from + 1,
				ArrowUp: from - columns,
				ArrowDown: from + columns,
				Home: 0,
				End: buttons.length - 1
			}
			if (!(event.key in moves)) {
				return
			}
			event.preventDefault()
			event.stopPropagation()
			const next = buttons[moves[event.key]]
			if (next) {
				setTabStop(next.dataset.part!)
				next.focus()
			}
		},
		{ signal }
	)

	const sync = () => {
		const voices = host.synth?.getAllVoiceCustomizations() ?? {}
		const anySolo = Object.values(voices).some((voice) => voice.solo)
		for (const [part, { button, flags }] of pads) {
			const { mute, solo, ...edits } = voices[part] ?? {}
			const selected = part === studio.selected()
			button.dataset.selected = String(selected)
			button.dataset.muted = String(Boolean(mute))
			button.dataset.silent = String(Boolean(mute) || (anySolo && !solo))
			if (selected) {
				button.setAttribute("aria-current", "true")
			} else {
				button.removeAttribute("aria-current")
			}
			flags.replaceChildren(
				...(solo ? [createFlag("S", "solo", "solo")] : []),
				...(mute ? [createFlag("M", "mute", "muted")] : []),
				...(Object.keys(edits).length > 0 ? [createFlag("", "edited", "edited")] : [])
			)
		}
		if (!element.contains(document.activeElement)) {
			setTabStop(studio.selected())
		}
	}

	const stopTimers = () => {
		for (const { timer } of pads.values()) {
			clearTimeout(timer)
		}
	}

	return {
		element,
		sync,
		show(list) {
			stopTimers()
			pads.clear()
			element.replaceChildren(...list.map(createPad))
			setTabStop(studio.selected())
			sync()
		},
		flash(part, velocity) {
			const pad = pads.get(part)
			if (!pad) {
				return
			}
			pad.button.style.setProperty("--ds-hit", velocity.toFixed(2))
			pad.button.dataset.active = "true"
			clearTimeout(pad.timer)
			pad.timer = setTimeout(() => {
				pad.button.dataset.active = "false"
			}, FLASH_MS)
		},
		setWaveform: (part, waveform) => pads.get(part)?.setWaveform(waveform),
		dispose: stopTimers
	}
}