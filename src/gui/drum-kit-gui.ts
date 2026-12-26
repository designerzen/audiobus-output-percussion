import type { DrumCompressorSettings } from "../drum-compressor.ts"
import type { DrumKitPresetId } from "../drum-kits.ts"
import {
	isPercussionPanningPresetId,
	PERCUSSION_PANNING_PRESETS,
	type PercussionPanningPresetId
} from "../percussion-stereo.ts"
import type { PercussionSynth } from "../percussion-synth.ts"
import type { PercussionTuningSettings } from "../percussion-tuning.ts"
import type {
	MasterToneSettings,
	PercussionKitSnapshot,
	PercussionRoomSettings
} from "../percussion-types.ts"
import {
	DRUM_PAD_GROUPS,
	EXTENDED_DRUM_PADS,
	getDrumPad,
	type DrumPadDefinition,
	type DrumPadGroup
} from "./drum-pads.ts"
import { installDrumKitStyle } from "./drum-kit-style.ts"
import {
	createButton,
	createFilePicker,
	createSegmented,
	createSelect,
	createSlider,
	createTabs,
	createToggle,
	make
} from "./gadgets.ts"
import { EVENT_KEY_DOWN } from "./gui-events.ts"
import { KitHistory } from "./kit-history.ts"
import { createKitPicker } from "./kit-picker.ts"
import { createMasterPanel } from "./master-panel.ts"
import { createMixerPanel } from "./mixer-panel.ts"
import { createPadGrid } from "./pad-grid.ts"
import { createSoundPanel } from "./sound-panel.ts"
import { createTuningPanel } from "./tuning-panel.ts"
import { VoicePreviews } from "./voice-preview.ts"

export { createKitPicker }
export {
	createButton,
	createSelect,
	createSlider,
	createSwitch,
	createToggle,
	make
} from "./gadgets.ts"

export interface DrumKitGuiOptions {
	volume: number
	channel?: number
	tuning: number
	decay: number
	snareReverb: number
	panningPreset: PercussionPanningPresetId
	kitPreset: DrumKitPresetId
	/** Host pattern settings participate in undo, but stay out of portable kit files. */
	performance?: Record<string, number | boolean | string>
}

export interface DrumKitGuiHost {
	readonly synth?: PercussionSynth
	readonly defaultTuningNote?: number
	createPerformancePanel?(studio: DrumStudio): DrumPanel
	getOptions(): DrumKitGuiOptions
	configure(patch: Partial<DrumKitGuiOptions>): void
	triggerPart(part: string, note: number, velocity: number): Promise<void> | void
	onConfigChanged?(listener: () => void, signal: AbortSignal): void
	/** Runs once an edit settles, so the host can save the voices and compressor. */
	voicesChanged?(): void
	/** Keys the host plays the first pads with. They are only shown here, not listened for. */
	readonly padKeys?: readonly string[]
}

export interface DrumKitGuiHandle {
	element: HTMLElement
	selectPart(part: string): void
	flashPart(part: string, velocity?: number): void
	sync(): void
	dispose(): void
}

/** A saved kit file: the synth's snapshot plus the host's own kit settings. */
type KitFile = Partial<PercussionKitSnapshot> & Partial<DrumKitGuiOptions>

/** What every panel needs from the studio. */
export interface DrumStudio {
	readonly host: DrumKitGuiHost
	readonly signal: AbortSignal
	/** Applies host settings now; call `commit` once the movement settles. */
	configure(patch: Partial<DrumKitGuiOptions>): void
	setCompressor(patch: Partial<DrumCompressorSettings>): void
	setTuningSettings(patch: Partial<PercussionTuningSettings>): void
	setRoom(patch: Partial<PercussionRoomSettings>): void
	setMasterTone(patch: Partial<MasterToneSettings>): void
	/** Repaints whatever depends on this voice's settings. */
	voiceEdited(part: string): void
	commit(): void
	play(part: string, velocity: number): void
	select(part: string): void
	selected(): string
}

export interface DrumPanel {
	readonly element: HTMLElement
	/** Matches every control to the current state without rebuilding it. */
	sync(): void
}

const METER_FALL = 0.88
const METER_IDLE_FRAMES = 45

/**
 * Real-time drum kit studio: playable pads, a sound editor for every voice, a mixer,
 * and the master bus.
 */
export function createDrumKitGui(host: DrumKitGuiHost): DrumKitGuiHandle {
	installDrumKitStyle()
	const controller = new AbortController()
	const { signal } = controller
	const { synth } = host
	const initial = host.getOptions()
	const flashes = new Set<ReturnType<typeof setTimeout>>()
	let selectedPart = "kick"
	let activeGroup: DrumPadGroup = "core"

	const status = make("output", "ds-status")
	status.setAttribute("aria-live", "polite")
	const say = (text: string) => {
		status.textContent = text
	}
	const groupPads = (): DrumPadDefinition[] =>
		EXTENDED_DRUM_PADS.filter((pad) => pad.group === activeGroup)

	const history = new KitHistory(
		() => {
			const {
				volume,
				channel,
				tuning,
				decay,
				snareReverb,
				panningPreset,
				kitPreset,
				performance
			} = host.getOptions()
			return {
				options: {
					volume,
					channel,
					tuning,
					decay,
					snareReverb,
					panningPreset,
					kitPreset,
					performance
				},
				kit: synth?.exportPreset()
			}
		},
		({ options, kit }) => {
			if (kit) {
				synth?.importPreset(kit)
			}
			host.configure(options)
			settled()
		}
	)
	const settled = () => {
		showHistory()
		host.voicesChanged?.()
		sync()
	}

	const studio: DrumStudio = {
		host,
		signal,
		configure(patch) {
			host.configure(patch)
			tuningPanel.sync()
			sound.sync()
			refreshPreviews()
		},
		setCompressor(patch) {
			synth?.setCompressor({ ...synth.getCompressor(), ...patch })
		},
		setTuningSettings(patch) {
			synth?.setTuningSettings(patch)
			tuningPanel.sync()
			sound.sync()
			refreshPreviews()
		},
		setRoom(patch) {
			synth?.setRoom(patch)
			refreshPreviews()
		},
		setMasterTone(patch) {
			synth?.setMasterTone(patch)
			refreshPreviews()
		},
		voiceEdited(part) {
			padGrid.sync()
			tuningPanel.sync()
			previews.request(part, true)
		},
		commit() {
			if (history.record()) {
				settled()
			}
		},
		play(part, velocity) {
			const pad = getDrumPad(part)
			if (!pad) {
				return
			}
			if (!synth) {
				flashPart(part, velocity / 127)
			}
			// Called at once: browsers only unlock audio inside the gesture itself.
			const fail = (error: unknown) => {
				if (!signal.aborted) {
					say(error instanceof Error ? error.message : String(error))
				}
			}
			try {
				void Promise.resolve(host.triggerPart(part, pad.note, velocity)).catch(fail)
			} catch (error) {
				fail(error)
			}
		},
		select(part) {
			const pad = getDrumPad(part)
			if (!pad || part === selectedPart) {
				return
			}
			selectedPart = part
			if (pad.group !== activeGroup) {
				showGroup(pad.group)
			}
			padGrid.sync()
			mixer?.sync()
			sound.show(part)
			tuningPanel.sync()
			previews.forget([part])
			previews.request(part, true)
		},
		selected: () => selectedPart
	}

	const padGrid = createPadGrid(studio)
	const sound = createSoundPanel(studio)
	const tuningPanel = createTuningPanel(studio)
	const mixer = synth && createMixerPanel(studio, synth)
	const master = createMasterPanel(studio)
	const performance = host.createPerformancePanel?.(studio)
	const previews = new VoicePreviews(
		() => synth,
		() => {
			const { tuning, decay } = host.getOptions()
			return { tuning, decay }
		},
		(part, waveform) => {
			padGrid.setWaveform(part, waveform)
			if (part === selectedPart) {
				sound.setWaveform(waveform)
			}
		}
	)
	const refreshPreviews = () => {
		previews.request(selectedPart, true)
		for (const pad of groupPads()) {
			previews.request(pad.part)
		}
	}
	const showGroup = (group: DrumPadGroup) => {
		activeGroup = group
		const list = groupPads()
		groups.set(group)
		padGrid.show(list)
		mixer?.show(list)
		previews.forget(list.map((pad) => pad.part))
		refreshPreviews()
	}

	// Kit bar: what the whole kit is, how loud it is, and the way back from any change.
	const kitSelect = createKitPicker(initial.kitPreset, (value) => {
		if (value !== host.getOptions().kitPreset) {
			studio.configure({ kitPreset: value })
			studio.commit()
		}
	})
	const stereoSelect = createSelect(
		"Stereo picture",
		PERCUSSION_PANNING_PRESETS.map(({ id, title }) => ({ name: title, value: id })),
		initial.panningPreset,
		(value) => {
			if (isPercussionPanningPresetId(value) && value !== host.getOptions().panningPreset) {
				studio.configure({ panningPreset: value })
				studio.commit()
			}
		}
	)
	const volume = createSlider({
		label: "Volume",
		name: "volume",
		value: initial.volume * 100,
		min: 0,
		max: 100,
		step: 1,
		unit: "%",
		onInput: (value) => host.configure({ volume: value / 100 }),
		onCommit: studio.commit
	})
	const undo = createButton("Undo", () => history.undo(), signal, "quiet")
	const redo = createButton("Redo", () => history.redo(), signal, "quiet")
	// Not `disabled`: that would drop keyboard focus as the last step is undone.
	const showHistory = () => {
		undo.setAttribute("aria-disabled", String(!history.canUndo))
		redo.setAttribute("aria-disabled", String(!history.canRedo))
	}
	showHistory()
	const actions = make("div", "ds-bar-actions", make("div", "ds-cluster", undo, redo))

	const saveKit = (source: PercussionSynth) => {
		const { volume: level, tuning, decay } = host.getOptions()
		const file: KitFile = { ...source.exportPreset(), volume: level, tuning, decay }
		const url = URL.createObjectURL(
			new Blob([JSON.stringify(file, null, "\t")], { type: "application/json" })
		)
		const link = make("a")
		link.href = url
		link.download = `drum-kit-${file.kitPreset}.json`
		link.click()
		setTimeout(() => URL.revokeObjectURL(url), 1000)
		say(`Saved ${link.download}`)
	}
	const loadKit = async (target: PercussionSynth, file: File) => {
		try {
			const kit = JSON.parse(await file.text()) as KitFile
			if (!kit || typeof kit !== "object" || !("voices" in kit || "kitPreset" in kit)) {
				throw new TypeError("Not a drum kit")
			}
			target.importPreset(kit)
			const numbers = (["volume", "tuning", "decay"] as const).filter((key) =>
				Number.isFinite(kit[key])
			)
			host.configure({
				...Object.fromEntries(numbers.map((key) => [key, kit[key]])),
				kitPreset: target.getKitPreset(),
				panningPreset: target.getPanningPreset(),
				snareReverb: target.getSnareReverb()
			})
			studio.commit()
			say(`Loaded ${file.name}`)
		} catch {
			say(`${file.name} is not a drum kit. Choose a .json file made with Save kit.`)
		}
	}
	if (synth) {
		actions.append(
			make(
				"div",
				"ds-cluster",
				createButton("Save kit", () => saveKit(synth), signal),
				createFilePicker("Load kit", ".json,application/json", (file) => {
					void loadKit(synth, file)
				})
			),
			status,
			createButton(
				"Reset all sounds",
				() => {
					synth.resetVoiceCustomization()
					studio.commit()
					say("Every sound is back to the kit's own settings. Undo restores your edits.")
				},
				signal,
				"quiet"
			)
		)
	}
	if (!synth) {
		actions.append(status)
	}
	const output = make("div", "ds-output", volume.element)
	const bar = make("section", "ds-card ds-bar", kitSelect.element, stereoSelect.element, output)
	bar.setAttribute("aria-label", "Kit")
	const meterLevel = make("span")
	if (synth) {
		const meter = make("div", "ds-meter", meterLevel)
		meter.setAttribute("aria-hidden", "true")
		output.append(meter)
	}
	bar.append(actions)

	// Pads and the editor beside them.
	const groups = createSegmented(
		"Drum group",
		DRUM_PAD_GROUPS.map(({ id, label }) => ({ name: label, value: id })),
		activeGroup,
		(value) => {
			if (value !== activeGroup) {
				showGroup(value as DrumPadGroup)
			}
		}
	)
	const padCard = make(
		"section",
		"ds-card ds-pads",
		groups.element,
		padGrid.element,
		make("p", "ds-hint", "Strike a pad lower down to play it harder.")
	)
	padCard.setAttribute("aria-label", "Drum pads")
	const padsVisible = createToggle(
		"Pads",
		true,
		(visible) => {
			padCard.hidden = !visible
		},
		"Show drum pads"
	)
	actions.prepend(padsVisible.element)
	const tabs = createTabs(
		"Drum editor",
		[
			...(performance ? [{ id: "groove", label: "Groove", panel: performance.element }] : []),
			{ id: "sound", label: "Sound", panel: sound.element },
			{ id: "tuning", label: "Tuning", panel: tuningPanel.element },
			...(mixer ? [{ id: "mixer", label: "Mixer", panel: mixer.element }] : []),
			{ id: "master", label: "Master", panel: master.element }
		],
		() => sync()
	)
	const editor = make("section", "ds-card ds-editor", tabs.element)
	editor.setAttribute("aria-label", "Drum editor")

	const root = make(
		"section",
		"nodrag nopan nowheel drum-studio",
		make("div", "ds-layout", bar, make("div", "ds-main", padCard, editor))
	)
	root.setAttribute("aria-label", "Drum kit controls")
	root.addEventListener(
		EVENT_KEY_DOWN,
		(event) => {
			const key = event.key.toLowerCase()
			if (!(event.ctrlKey || event.metaKey) || event.altKey || !["z", "y"].includes(key)) {
				return
			}
			const forward = key === "y" || event.shiftKey
			if (forward ? history.redo() : history.undo()) {
				event.preventDefault()
				event.stopPropagation()
			}
		},
		{ signal }
	)

	// Lights and meters follow every hit, whether it came from a pad, MIDI or a pattern.
	const flashPart = (part: string, velocity = 0.8) => {
		padGrid.flash(part, velocity)
		if (part === selectedPart) {
			sound.flash()
		}
	}
	const context = synth?.output.context
	const analyser =
		typeof context?.createAnalyser === "function" ? context.createAnalyser() : undefined
	if (synth && analyser) {
		analyser.fftSize = 1024
		synth.output.connect(analyser)
	}
	const samples = new Float32Array(analyser?.fftSize ?? 0)
	let frame: number | undefined
	let level = 0
	let quiet = 0
	const drawMeter = () => {
		analyser!.getFloatTimeDomainData(samples)
		let peak = 0
		for (const sample of samples) {
			peak = Math.max(peak, Math.abs(sample))
		}
		level = Math.max(peak, level * METER_FALL)
		quiet = level < 0.002 ? quiet + 1 : 0
		const quietPart = 100 * (1 - Math.min(1, Math.sqrt(level)))
		meterLevel.style.clipPath = `inset(0 ${quietPart.toFixed(1)}% 0 0)`
		master.meter(synth!.getGainReduction())
		frame =
			quiet < METER_IDLE_FRAMES && !signal.aborted
				? requestAnimationFrame(drawMeter)
				: undefined
	}
	const stopWatching = synth?.onHit((part, velocity, at) => {
		const wait = Math.max(0, (at - synth.output.context.currentTime) * 1000)
		const timer = setTimeout(() => {
			flashes.delete(timer)
			flashPart(part, velocity)
			if (analyser) {
				quiet = 0
				frame ??= requestAnimationFrame(drawMeter)
			}
		}, wait)
		flashes.add(timer)
	})

	const sync = () => {
		const options = host.getOptions()
		kitSelect.set(options.kitPreset)
		stereoSelect.set(options.panningPreset)
		volume.set(options.volume * 100)
		padGrid.sync()
		sound.sync()
		tuningPanel.sync()
		mixer?.sync()
		master.sync()
		performance?.sync()
		refreshPreviews()
	}
	host.onConfigChanged?.(sync, signal)

	padGrid.show(groupPads())
	mixer?.show(groupPads())
	sound.show(selectedPart)
	sync()

	return {
		element: root,
		selectPart: studio.select,
		flashPart,
		sync,
		dispose() {
			controller.abort()
			stopWatching?.()
			previews.dispose()
			for (const timer of flashes) {
				clearTimeout(timer)
			}
			if (frame !== undefined) {
				cancelAnimationFrame(frame)
			}
			if (analyser) {
				synth?.output.disconnect(analyser)
			}
			padGrid.dispose()
			root.remove()
		}
	}
}