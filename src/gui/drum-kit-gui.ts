import { DRUM_COMPRESSOR_PARAMETERS, type DrumCompressorSettings } from "../drum-compressor.ts"
import { GENERAL_MIDI_PERCUSSION_NOTES } from "../percussion-note-map.ts"
import {
	DRUM_KIT_PRESETS,
	HAT_VOICE_PRESETS,
	isDrumKitPresetId,
	KICK_PRESETS,
	SNARE_PRESETS,
	type DrumKitPresetId
} from "../percussion-presets.ts"
import {
	isPercussionPanningPresetId,
	PERCUSSION_PANNING_PRESETS,
	type PercussionPanningPresetId
} from "../percussion-stereo.ts"
import type { PercussionSynth } from "../percussion-synth.ts"
import type { VoiceCustomization } from "../percussion-types.ts"

const STYLE_ID = "audiobus-percussion-gui-style"

const GUI_CSS = `
.drum-studio{--ds-surface:var(--col-surface-sunken,#12141a);--ds-card:var(--col-surface-raised,#1b1f2a);--ds-text:var(--col-fg,#f2f5fb);--ds-muted:var(--col-muted,#9aa4b8);--ds-border:var(--col-line,#2c3344);--ds-accent:var(--col-accent,#f97316);--ds-accent-2:#38bdf8;--ag-surface:var(--ds-surface);--ag-surface-muted:var(--ds-card);--ag-text:var(--ds-text);--ag-text-muted:var(--ds-muted);--ag-border:var(--ds-border);--ag-control-border:var(--ds-border);--ag-track:#252b3b;--ag-accent:var(--ds-accent);--ag-on-accent:#090b10;--ag-font-body:var(--font-ui,system-ui,sans-serif);--ag-font-heading:var(--font-ui,system-ui,sans-serif);--ag-radius-control:8px;display:grid;gap:1rem;padding:0.85rem;color:var(--ds-text);font-family:var(--ag-font-body);inline-size:100%;box-sizing:border-box}
.drum-studio *{box-sizing:border-box}
.drum-studio-section{background:var(--ds-card);border:1px solid var(--ds-border);border-radius:12px;padding:0.85rem;display:grid;gap:0.75rem}
.drum-studio-header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.5rem}
.drum-studio-title{margin:0;font-size:0.82rem;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--ds-muted)}
.drum-studio-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,12.5rem),1fr));gap:0.75rem}
.drum-studio-tabs{display:flex;flex-wrap:wrap;gap:0.35rem}
.drum-studio-tab{background:transparent;color:var(--ds-muted);border:1px solid var(--ds-border);border-radius:999px;padding:0.3rem 0.7rem;font-size:0.78rem;cursor:pointer}
.drum-studio-tab[aria-pressed="true"]{background:var(--ds-accent);color:#090b10;border-color:var(--ds-accent);font-weight:700}
.drum-pad-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(6.8rem,1fr));gap:0.55rem}
.drum-pad{position:relative;min-height:4.3rem;padding:0.55rem;border-radius:10px;border:1px solid var(--ds-border);background:linear-gradient(180deg,color-mix(in srgb,var(--ds-card) 85%,#fff 15%),var(--ds-surface));color:var(--ds-text);display:flex;flex-direction:column;justify-content:space-between;align-items:flex-start;text-align:left;cursor:pointer;touch-action:none;transition:transform 70ms ease,border-color 120ms ease,box-shadow 120ms ease}
.drum-pad:hover{border-color:var(--ds-accent)}
.drum-pad[data-selected="true"]{border-color:var(--ds-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--ds-accent) 35%,transparent)}
.drum-pad[data-active="true"]{transform:scale(0.96);box-shadow:0 0 18px color-mix(in srgb,var(--ds-accent) 60%,transparent)}
.drum-pad[data-muted="true"]{opacity:0.45}
.drum-pad-name{font-size:0.84rem;font-weight:600;line-height:1.15}
.drum-pad-meta{font-size:0.7rem;color:var(--ds-muted);display:flex;justify-content:space-between;width:100%;align-items:center}
.drum-pad-badge{font-size:0.65rem;padding:0.08rem 0.32rem;border-radius:4px;background:color-mix(in srgb,var(--ds-accent-2) 22%,transparent);color:var(--ds-accent-2);font-weight:700}
.drum-studio-actions{display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center}
.drum-studio-btn{background:var(--ds-surface);color:var(--ds-text);border:1px solid var(--ds-border);border-radius:8px;padding:0.35rem 0.68rem;font-size:0.78rem;cursor:pointer}
.drum-studio-btn:hover{border-color:var(--ds-accent)}
.drum-studio-btn.primary{background:var(--ds-accent);color:#090b10;border-color:var(--ds-accent);font-weight:700}
.drum-studio details>summary{cursor:pointer;font-size:0.82rem;font-weight:700;letter-spacing:0.04em;color:var(--ds-muted);user-select:none}
.drum-studio .ds-number{display:block;min-width:0}
.drum-studio .ds-number-model{position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);opacity:0;pointer-events:none}
.drum-studio-status{font-size:0.78rem;color:var(--ds-muted);min-height:1.1em}
`

export interface DrumPadDefinition {
	readonly part: string
	readonly name: string
	readonly note: number
	readonly group: "core" | "toms" | "latin" | "fx"
}

export const CORE_DRUM_PADS: readonly DrumPadDefinition[] = [
	{ part: "kick", name: "Kick", note: 36, group: "core" },
	{ part: "snare", name: "Snare", note: 38, group: "core" },
	{ part: "hatClosed", name: "Closed hi-hat", note: 42, group: "core" },
	{ part: "hatOpen", name: "Open hi-hat", note: 46, group: "core" },
	{ part: "tomLow", name: "Low tom", note: 45, group: "core" },
	{ part: "tomHigh", name: "High tom", note: 50, group: "core" },
	{ part: "clap", name: "Clap", note: 39, group: "core" },
	{ part: "crash", name: "Crash", note: 49, group: "core" },
	{ part: "cowbell", name: "Cowbell", note: 56, group: "core" },
	{ part: "congaHigh", name: "High conga", note: 63, group: "core" },
	{ part: "congaLow", name: "Low conga", note: 64, group: "core" },
	{ part: "ride", name: "Ride", note: 51, group: "core" }
]

export const EXTENDED_DRUM_PADS: readonly DrumPadDefinition[] = [
	...CORE_DRUM_PADS,
	{ part: "kickAcoustic", name: "Acoustic Kick", note: 35, group: "toms" },
	{ part: "snareElectric", name: "Electric Snare", note: 40, group: "toms" },
	{ part: "hatPedal", name: "Pedal Hi-hat", note: 44, group: "toms" },
	{ part: "tomFloorLow", name: "Low Floor Tom", note: 41, group: "toms" },
	{ part: "tomFloorHigh", name: "High Floor Tom", note: 43, group: "toms" },
	{ part: "tomMid", name: "Mid Tom", note: 47, group: "toms" },
	{ part: "tomMidHigh", name: "High-Mid Tom", note: 48, group: "toms" },
	{ part: "rideBell", name: "Ride Bell", note: 53, group: "toms" },
	{ part: "splash", name: "Splash", note: 55, group: "toms" },
	{ part: "china", name: "China", note: 52, group: "toms" },
	{ part: "crash2", name: "Crash 2", note: 57, group: "toms" },
	{ part: "ride2", name: "Ride 2", note: 59, group: "toms" },
	{ part: "bongoHigh", name: "High Bongo", note: 60, group: "latin" },
	{ part: "bongoLow", name: "Low Bongo", note: 61, group: "latin" },
	{ part: "congaMute", name: "Mute Conga", note: 62, group: "latin" },
	{ part: "timbaleHigh", name: "High Timbale", note: 65, group: "latin" },
	{ part: "timbaleLow", name: "Low Timbale", note: 66, group: "latin" },
	{ part: "agogoHigh", name: "High Agogo", note: 67, group: "latin" },
	{ part: "agogoLow", name: "Low Agogo", note: 68, group: "latin" },
	{ part: "cabasa", name: "Cabasa", note: 69, group: "latin" },
	{ part: "maracas", name: "Maracas", note: 70, group: "latin" },
	{ part: "guiroShort", name: "Short Guiro", note: 73, group: "latin" },
	{ part: "guiroLong", name: "Long Guiro", note: 74, group: "latin" },
	{ part: "claves", name: "Claves", note: 75, group: "latin" },
	{ part: "surdoMute", name: "Muted Surdo", note: 86, group: "latin" },
	{ part: "surdoOpen", name: "Open Surdo", note: 87, group: "latin" },
	{ part: "rimshot", name: "Rim Shot", note: 37, group: "fx" },
	{ part: "crossStick", name: "Cross Stick", note: 37, group: "fx" },
	{ part: "tambourine", name: "Tambourine", note: 54, group: "fx" },
	{ part: "vibraslap", name: "Vibraslap", note: 58, group: "fx" },
	{ part: "woodblockHigh", name: "Woodblock", note: 76, group: "fx" },
	{ part: "woodblockLow", name: "Low Woodblock", note: 77, group: "fx" },
	{ part: "cuicaMute", name: "Muted Cuica", note: 78, group: "fx" },
	{ part: "cuicaOpen", name: "Open Cuica", note: 79, group: "fx" },
	{ part: "triangleMute", name: "Muted Triangle", note: 80, group: "fx" },
	{ part: "triangleOpen", name: "Open Triangle", note: 81, group: "fx" },
	{ part: "jingleBell", name: "Jingle Bell", note: 83, group: "fx" },
	{ part: "starChime", name: "Star Chime", note: 84, group: "fx" },
	{ part: "syndrum", name: "Syndrum", note: 47, group: "fx" },
	{ part: "laserTom", name: "Laser Tom", note: 48, group: "fx" },
	{ part: "metalHit", name: "Metal Hit", note: 53, group: "fx" }
]

export interface DrumKitGuiHost {
	readonly synth?: PercussionSynth
	getOptions(): {
		volume: number
		channel?: number
		tuning: number
		decay: number
		snareReverb: number
		panningPreset: PercussionPanningPresetId
		kitPreset: DrumKitPresetId
		compressor?: DrumCompressorSettings
	}
	configure(patch: Record<string, unknown>): void
	triggerPart(part: string, note: number, velocity: number): Promise<void> | void
	onConfigChanged?(listener: () => void, signal: AbortSignal): void
}

export interface DrumKitGuiHandle {
	element: HTMLElement
	selectPart(part: string): void
	flashPart(part: string): void
	sync(): void
	dispose(): void
}

function installStyle(): void {
	if (typeof document === "undefined" || document.getElementById(STYLE_ID)) {
		return
	}
	const style = document.createElement("style")
	style.id = STYLE_ID
	style.textContent = GUI_CSS
	document.head.append(style)
}

const gadgetsSupported = () =>
	typeof HTMLElement !== "undefined" &&
	typeof HTMLElement.prototype.attachInternals === "function"

function createSlider(
	parent: HTMLElement,
	title: string,
	value: number,
	min: number,
	max: number,
	step: number,
	onChange: (value: number) => void,
	name?: string
): HTMLInputElement {
	if (gadgetsSupported()) {
		void import("accessible-gadgets/src/components/slider")
	}
	const wrap = document.createElement("div")
	wrap.className = "ds-number"
	const slider = document.createElement("ag-slider") as HTMLElement & { value: number }
	slider.setAttribute("label", title)
	slider.setAttribute("min", String(min))
	slider.setAttribute("max", String(max))
	slider.setAttribute("step", String(step))
	slider.setAttribute("value", String(value))

	const input = document.createElement("input")
	input.type = "number"
	input.className = "ds-number-model"
	input.tabIndex = -1
	input.setAttribute("aria-hidden", "true")
	if (name) {
		input.name = name
	}
	input.min = String(min)
	input.max = String(max)
	input.step = String(step)
	input.value = String(value)

	const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!
	Object.defineProperty(input, "value", {
		get: () => native.get!.call(input),
		set: (next: string) => {
			native.set!.call(input, next)
			const numeric = Number(next)
			if (Number.isFinite(numeric) && Number(slider.value) !== numeric) {
				slider.value = numeric
			}
		}
	})

	const commit = (next: number) => {
		const clamped = Math.min(max, Math.max(min, step === 1 ? Math.round(next) : next))
		native.set!.call(input, String(clamped))
		value = clamped
		onChange(clamped)
	}

	input.addEventListener("change", () => {
		if (Number.isFinite(input.valueAsNumber)) {
			commit(input.valueAsNumber)
		} else {
			input.value = String(value)
		}
	})
	slider.addEventListener("change", (event) => {
		event.stopPropagation()
		const next = Number(slider.value)
		if (Number.isFinite(next) && next !== value) {
			commit(next)
		}
	})

	wrap.append(slider, input)
	parent.append(wrap)
	return input
}

function createSelect(
	title: string,
	choices: ReadonlyArray<{ name: string; value: string }>,
	selected: string,
	onChange: (value: string) => void
) {
	if (gadgetsSupported()) {
		void import("accessible-gadgets/src/components/select")
	}
	const host = document.createElement("ag-select")
	const control = document.createElement("ui-select") as HTMLElement & { value: string }
	const labelWrap = document.createElement("ui-select-label")
	labelWrap.setAttribute("as-child", "")
	const label = document.createElement("label")
	label.textContent = title
	labelWrap.append(label)

	const triggerWrap = document.createElement("ui-select-trigger")
	const trigger = document.createElement("button")
	trigger.type = "button"
	trigger.className = "select-trigger"
	trigger.append(document.createElement("ui-select-value"))
	triggerWrap.append(trigger)

	const content = document.createElement("ui-select-content")
	for (const choice of choices) {
		const item = document.createElement("ui-select-item")
		item.setAttribute("value", choice.value)
		const text = document.createElement("ui-select-item-text")
		text.textContent = choice.name
		const indicator = document.createElement("ui-select-item-indicator")
		indicator.setAttribute("aria-hidden", "true")
		indicator.textContent = "✓"
		item.append(text, indicator)
		content.append(item)
	}

	control.setAttribute("default-value", selected)
	control.append(labelWrap, triggerWrap, content)
	host.append(control)

	control.addEventListener("value-change", (event) => {
		const value = (event as CustomEvent<{ value: string }>).detail?.value
		if (typeof value === "string") {
			onChange(value)
		}
	})

	const set = (value: string) => {
		if (typeof customElements !== "undefined" && customElements.get("ui-select")) {
			control.value = value
		} else {
			control.setAttribute("default-value", value)
		}
	}
	return { host, set }
}

function createSwitch(title: string, checked: boolean, onChange: (checked: boolean) => void) {
	if (gadgetsSupported()) {
		void import("accessible-gadgets/src/components/switch")
	}
	const host = document.createElement("ag-switch")
	const field = document.createElement("ui-field")
	const label = document.createElement("label")
	label.className = "choice-label switch-label"
	const caption = document.createElement("span")
	caption.textContent = title
	const control = document.createElement("ui-switch") as HTMLElement & { checked: boolean }
	if (checked) {
		control.setAttribute("default-checked", "")
	}
	control.append(document.createElement("ui-switch-thumb"))
	label.append(caption, control)
	field.append(label)
	host.append(field)
	control.addEventListener("checked-change", (event) => {
		onChange(Boolean((event as CustomEvent<{ value: boolean }>).detail?.value))
	})
	return { host, control }
}

interface SynthParamSpec {
	key: keyof VoiceCustomization
	label: string
	min: number
	max: number
	step: number
	fallback: number
}

function getSynthParamsForPart(part: string): SynthParamSpec[] {
	if (part === "kick" || part === "kickAcoustic") {
		const base = KICK_PRESETS[part] ?? KICK_PRESETS.kick
		return [
			{
				key: "sineEnd",
				label: "Sub pitch (Hz)",
				min: 24,
				max: 110,
				step: 1,
				fallback: base.sineEnd
			},
			{
				key: "sineStart",
				label: "Punch start (Hz)",
				min: 60,
				max: 320,
				step: 2,
				fallback: base.sineStart
			},
			{
				key: "pitchDecay",
				label: "Pitch sweep (s)",
				min: 0.015,
				max: 0.28,
				step: 0.005,
				fallback: base.pitchDecay
			},
			{
				key: "subGain",
				label: "Sub weight",
				min: 0,
				max: 1.4,
				step: 0.02,
				fallback: base.subGain
			},
			{
				key: "bodyGain",
				label: "Body punch",
				min: 0,
				max: 1.4,
				step: 0.02,
				fallback: base.bodyGain
			}
		]
	}
	if (part === "snare" || part === "snareElectric") {
		const base = SNARE_PRESETS[part] ?? SNARE_PRESETS.snare
		return [
			{
				key: "triStart",
				label: "Body start (Hz)",
				min: 100,
				max: 420,
				step: 5,
				fallback: base.triStart
			},
			{
				key: "triEnd",
				label: "Body end (Hz)",
				min: 70,
				max: 280,
				step: 5,
				fallback: base.triEnd
			},
			{
				key: "bodyLevel",
				label: "Body level",
				min: 0,
				max: 1.4,
				step: 0.02,
				fallback: base.bodyLevel
			},
			{
				key: "noiseLevel",
				label: "Snare wires",
				min: 0,
				max: 1.4,
				step: 0.02,
				fallback: base.noiseLevel
			},
			{
				key: "shellLevel",
				label: "Shell ring",
				min: 0,
				max: 1.2,
				step: 0.02,
				fallback: base.shellLevel
			},
			{
				key: "crackLevel",
				label: "Stick crack",
				min: 0,
				max: 1.4,
				step: 0.02,
				fallback: base.crackLevel
			},
			{
				key: "bandpassEnd",
				label: "Wire tone (Hz)",
				min: 1200,
				max: 9000,
				step: 100,
				fallback: base.bandpassEnd
			},
			{
				key: "drive",
				label: "Saturation drive",
				min: 1,
				max: 6,
				step: 0.1,
				fallback: base.drive
			},
			{
				key: "crunchMix",
				label: "Crunch mix",
				min: 0,
				max: 1,
				step: 0.02,
				fallback: base.crunchMix
			}
		]
	}
	if (part === "hatClosed" || part === "hatOpen" || part === "hatPedal") {
		const base = HAT_VOICE_PRESETS[part] ?? HAT_VOICE_PRESETS.hatClosed
		return [
			{
				key: "fundamental",
				label: "Metallic pitch",
				min: 22,
				max: 90,
				step: 1,
				fallback: base.fundamental
			},
			{
				key: "bandpass",
				label: "Bandpass (Hz)",
				min: 3000,
				max: 16000,
				step: 200,
				fallback: base.bandpass
			},
			{
				key: "highpass",
				label: "Highpass (Hz)",
				min: 2000,
				max: 12000,
				step: 200,
				fallback: base.highpass
			},
			{
				key: "lowpass",
				label: "Lowpass (Hz)",
				min: 4000,
				max: 18000,
				step: 200,
				fallback: base.lowpass
			},
			{
				key: "metallicGain",
				label: "Metallic level",
				min: 0,
				max: 0.35,
				step: 0.01,
				fallback: base.metallicGain
			},
			{
				key: "noiseGain",
				label: "Air sizzle",
				min: 0,
				max: 0.25,
				step: 0.005,
				fallback: base.noiseGain ?? 0
			}
		]
	}
	return []
}

/**
 * Interactive real-time Drum Kit Studio GUI with master kit controls,
 * velocity-sensitive pads, bus compressor, and per-voice sound customizer.
 */
export function createDrumKitGui(host: DrumKitGuiHost): DrumKitGuiHandle {
	installStyle()
	const controller = new AbortController()
	const { signal } = controller

	const root = document.createElement("section")
	root.className = "nodrag nopan nowheel drum-studio"
	root.setAttribute("aria-label", "Drum kit controls")

	const status = document.createElement("output")
	status.className = "drum-studio-status"
	status.setAttribute("aria-live", "polite")

	let activeGroup: DrumPadDefinition["group"] = "core"
	let selectedPart = "kick"
	const padButtons = new Map<string, HTMLButtonElement>()
	const flashTimers = new Map<string, ReturnType<typeof setTimeout>>()

	// --- 1. Master & Kit Character Section ---
	const masterSection = document.createElement("div")
	masterSection.className = "drum-studio-section"
	const masterHeader = document.createElement("div")
	masterHeader.className = "drum-studio-header"
	const masterTitle = document.createElement("h3")
	masterTitle.className = "drum-studio-title"
	masterTitle.textContent = "Kit & Master"
	const masterActions = document.createElement("div")
	masterActions.className = "drum-studio-actions"
	const resetAllBtn = document.createElement("button")
	resetAllBtn.type = "button"
	resetAllBtn.className = "drum-studio-btn"
	resetAllBtn.textContent = "Reset custom voices"
	resetAllBtn.addEventListener(
		"click",
		() => {
			host.synth?.resetVoiceCustomization()
			renderInspector()
			updatePadBadges()
			status.textContent = "Reset all custom drum voice tweaks."
		},
		{ signal }
	)
	masterActions.append(resetAllBtn)
	masterHeader.append(masterTitle, masterActions)

	const masterGrid = document.createElement("div")
	masterGrid.className = "drum-studio-grid"

	const initial = host.getOptions()
	const kitSelect = createSelect(
		"Kit character",
		DRUM_KIT_PRESETS.map((preset) => ({ name: preset.title, value: preset.id })),
		initial.kitPreset,
		(value) => {
			if (isDrumKitPresetId(value)) {
				host.configure({ kitPreset: value })
				renderInspector()
			}
		}
	)
	const stereoSelect = createSelect(
		"Stereo kit",
		PERCUSSION_PANNING_PRESETS.map((preset) => ({ name: preset.title, value: preset.id })),
		initial.panningPreset,
		(value) => {
			if (isPercussionPanningPresetId(value)) {
				host.configure({ panningPreset: value })
			}
		}
	)
	masterGrid.append(kitSelect.host, stereoSelect.host)

	const masterInputs: Array<{ key: string; input: HTMLInputElement }> = []
	const addMasterSlider = (
		key: string,
		label: string,
		value: number,
		min: number,
		max: number,
		step: number
	) => {
		const input = createSlider(
			masterGrid,
			label,
			value,
			min,
			max,
			step,
			(next) => host.configure({ [key]: next }),
			key
		)
		masterInputs.push({ key, input })
	}
	addMasterSlider("volume", "Volume", initial.volume, 0, 1, 0.01)
	if (initial.channel !== undefined) {
		addMasterSlider("channel", "MIDI channel", initial.channel, 0, 16, 1)
	}
	addMasterSlider("tuning", "Tuning (semitones)", initial.tuning, -24, 24, 1)
	addMasterSlider("decay", "Decay", initial.decay, 0.1, 4, 0.1)
	addMasterSlider("snareReverb", "Snare room", initial.snareReverb, 0, 1, 0.01)
	masterSection.append(masterHeader, masterGrid)

	// Optional Bus Compressor collapsible strip when synth is available
	if (host.synth) {
		const compDetails = document.createElement("details")
		const compSummary = document.createElement("summary")
		compSummary.textContent = "Drum bus compressor"
		const compGrid = document.createElement("div")
		compGrid.className = "drum-studio-grid"
		compGrid.style.marginTop = "0.65rem"
		const compState = host.synth.getCompressor()
		const compSwitch = createSwitch("Compressor enabled", compState.compressorEnabled, (on) => {
			const next = { ...host.synth!.getCompressor(), compressorEnabled: on }
			host.synth!.setCompressor(next)
		})
		compGrid.append(compSwitch.host)
		for (const [key, spec] of Object.entries(DRUM_COMPRESSOR_PARAMETERS)) {
			const k = key as keyof typeof DRUM_COMPRESSOR_PARAMETERS
			createSlider(
				compGrid,
				`${spec.name} (${spec.unit})`,
				compState[k],
				spec.min,
				spec.max,
				spec.step,
				(val) => {
					const next = { ...host.synth!.getCompressor(), [k]: val }
					host.synth!.setCompressor(next)
				}
			)
		}
		compDetails.append(compSummary, compGrid)
		masterSection.append(compDetails)
	}

	// --- 2. Interactive Velocity Pad Matrix ---
	const padSection = document.createElement("div")
	padSection.className = "drum-studio-section"
	const padHeader = document.createElement("div")
	padHeader.className = "drum-studio-header"
	const padTitle = document.createElement("h3")
	padTitle.className = "drum-studio-title"
	padTitle.textContent = "Pads (tap to play & customize)"
	const tabRow = document.createElement("div")
	tabRow.className = "drum-studio-tabs"
	const groups: Array<{ id: DrumPadDefinition["group"]; label: string }> = [
		{ id: "core", label: "Core Kit (12)" },
		{ id: "toms", label: "Toms & Cymbals" },
		{ id: "latin", label: "Latin & World" },
		{ id: "fx", label: "FX & Percussion" }
	]
	const tabButtons = new Map<DrumPadDefinition["group"], HTMLButtonElement>()
	const padGrid = document.createElement("div")
	padGrid.className = "drum-pad-grid"

	const flashPart = (part: string) => {
		const btn = padButtons.get(part)
		if (!btn) {
			return
		}
		btn.dataset.active = "true"
		const prev = flashTimers.get(part)
		if (prev) {
			clearTimeout(prev)
		}
		flashTimers.set(
			part,
			setTimeout(() => {
				btn.dataset.active = "false"
			}, 110)
		)
	}

	const updatePadBadges = () => {
		for (const [part, btn] of padButtons) {
			const custom = host.synth?.getVoiceCustomization(part)
			btn.dataset.selected = String(part === selectedPart)
			btn.dataset.muted = String(Boolean(custom?.mute))
			const badge = btn.querySelector<HTMLElement>(".drum-pad-badge")
			if (badge) {
				const labels: string[] = []
				if (custom?.solo) {
					labels.push("S")
				}
				if (custom?.mute) {
					labels.push("M")
				}
				if (custom && Object.keys(custom).some((k) => k !== "mute" && k !== "solo")) {
					labels.push("EDITED")
				}
				badge.textContent = labels.join(" ")
				badge.hidden = labels.length === 0
			}
		}
	}

	const renderPads = () => {
		padGrid.replaceChildren()
		padButtons.clear()
		const list = EXTENDED_DRUM_PADS.filter((pad) => pad.group === activeGroup)
		for (const pad of list) {
			const button = document.createElement("button")
			button.type = "button"
			button.className = "drum-pad"
			button.title = `${pad.name} (MIDI ${pad.note})`
			button.dataset.part = pad.part

			const nameEl = document.createElement("span")
			nameEl.className = "drum-pad-name"
			nameEl.textContent = pad.name

			const metaEl = document.createElement("span")
			metaEl.className = "drum-pad-meta"
			const noteEl = document.createElement("span")
			noteEl.textContent = `MIDI ${pad.note}`
			const badgeEl = document.createElement("span")
			badgeEl.className = "drum-pad-badge"
			badgeEl.hidden = true
			metaEl.append(noteEl, badgeEl)
			button.append(nameEl, metaEl)

			const trigger = async (velocity: number) => {
				selectPart(pad.part)
				flashPart(pad.part)
				try {
					await host.triggerPart(pad.part, pad.note, velocity)
				} catch (error) {
					if (!signal.aborted) {
						status.textContent = error instanceof Error ? error.message : String(error)
					}
				}
			}

			button.addEventListener(
				"pointerdown",
				(event) => {
					if (event.button !== 0) {
						return
					}
					event.preventDefault()
					const velocity =
						event.pointerType !== "mouse" && event.pressure > 0
							? event.pressure * 127
							: 100
					void trigger(velocity)
				},
				{ signal }
			)
			button.addEventListener(
				"click",
				(event) => {
					if (event.detail === 0) {
						void trigger(100)
					}
				},
				{ signal }
			)

			padButtons.set(pad.part, button)
			padGrid.append(button)
		}
		updatePadBadges()
	}

	for (const group of groups) {
		const tab = document.createElement("button")
		tab.type = "button"
		tab.className = "drum-studio-tab"
		tab.textContent = group.label
		tab.setAttribute("aria-pressed", String(group.id === activeGroup))
		tab.addEventListener(
			"click",
			() => {
				activeGroup = group.id
				for (const [id, el] of tabButtons) {
					el.setAttribute("aria-pressed", String(id === activeGroup))
				}
				renderPads()
			},
			{ signal }
		)
		tabButtons.set(group.id, tab)
		tabRow.append(tab)
	}
	padHeader.append(padTitle, tabRow)
	padSection.append(padHeader, padGrid)

	// --- 3. Real-Time Per-Voice Sound Customizer ---
	const inspectorSection = document.createElement("div")
	inspectorSection.className = "drum-studio-section"

	const renderInspector = () => {
		inspectorSection.replaceChildren()
		const def = EXTENDED_DRUM_PADS.find((pad) => pad.part === selectedPart)
		const note = def?.note ?? GENERAL_MIDI_PERCUSSION_NOTES[selectedPart] ?? 36
		const label = def?.name ?? selectedPart

		const header = document.createElement("div")
		header.className = "drum-studio-header"
		const title = document.createElement("h3")
		title.className = "drum-studio-title"
		title.textContent = `Voice Customizer — ${label} (MIDI ${note})`

		const actions = document.createElement("div")
		actions.className = "drum-studio-actions"
		for (const [text, vel] of [
			["Soft", 48],
			["Med", 96],
			["Loud", 127]
		] as const) {
			const btn = document.createElement("button")
			btn.type = "button"
			btn.className = text === "Loud" ? "drum-studio-btn primary" : "drum-studio-btn"
			btn.textContent = text
			btn.addEventListener(
				"click",
				() => {
					flashPart(selectedPart)
					void host.triggerPart(selectedPart, note, vel)
				},
				{ signal }
			)
			actions.append(btn)
		}

		if (host.synth) {
			const resetVoice = document.createElement("button")
			resetVoice.type = "button"
			resetVoice.className = "drum-studio-btn"
			resetVoice.textContent = "Reset voice"
			resetVoice.addEventListener(
				"click",
				() => {
					host.synth!.resetVoiceCustomization(selectedPart)
					renderInspector()
					updatePadBadges()
				},
				{ signal }
			)
			actions.append(resetVoice)
		}
		header.append(title, actions)
		inspectorSection.append(header)

		if (!host.synth) {
			const noteEl = document.createElement("p")
			noteEl.className = "drum-studio-status"
			noteEl.textContent =
				"Using an external percussion output; per-voice synth controls are active on the native engine."
			inspectorSection.append(noteEl)
			return
		}

		const custom = host.synth.getVoiceCustomization(selectedPart)
		const updateVoice = (patch: Partial<VoiceCustomization>) => {
			host.synth!.setVoiceCustomization(selectedPart, patch)
			updatePadBadges()
		}

		const channelGrid = document.createElement("div")
		channelGrid.className = "drum-studio-grid"
		createSlider(channelGrid, "Voice level", custom.level ?? 1, 0, 2, 0.02, (v) =>
			updateVoice({ level: v })
		)
		createSlider(channelGrid, "Voice tuning (st)", custom.tuning ?? 0, -24, 24, 0.5, (v) =>
			updateVoice({ tuning: v })
		)
		createSlider(channelGrid, "Voice decay", custom.decay ?? 1, 0.15, 3, 0.05, (v) =>
			updateVoice({ decay: v })
		)
		createSlider(channelGrid, "Voice pan", custom.pan ?? 0, -1, 1, 0.02, (v) =>
			updateVoice({ pan: v })
		)
		const muteSw = createSwitch("Mute", Boolean(custom.mute), (mute) => updateVoice({ mute }))
		const soloSw = createSwitch("Solo", Boolean(custom.solo), (solo) => updateVoice({ solo }))
		channelGrid.append(muteSw.host, soloSw.host)
		inspectorSection.append(channelGrid)

		const synthParams = getSynthParamsForPart(selectedPart)
		if (synthParams.length > 0) {
			const subTitle = document.createElement("h4")
			subTitle.className = "drum-studio-title"
			subTitle.textContent = "Synthesis Engine"
			const synthGrid = document.createElement("div")
			synthGrid.className = "drum-studio-grid"
			for (const param of synthParams) {
				const current = (custom[param.key] as number | undefined) ?? param.fallback
				createSlider(
					synthGrid,
					param.label,
					current,
					param.min,
					param.max,
					param.step,
					(v) => updateVoice({ [param.key]: v })
				)
			}
			inspectorSection.append(subTitle, synthGrid)
		}
	}

	const selectPart = (part: string) => {
		if (selectedPart === part) {
			return
		}
		selectedPart = part
		updatePadBadges()
		renderInspector()
	}

	const sync = () => {
		const opts = host.getOptions()
		kitSelect.set(opts.kitPreset)
		stereoSelect.set(opts.panningPreset)
		for (const { key, input } of masterInputs) {
			const val = (opts as Record<string, unknown>)[key]
			if (val !== undefined) {
				input.value = String(val)
			}
		}
	}

	host.onConfigChanged?.(sync, signal)

	renderPads()
	renderInspector()
	root.append(masterSection, padSection, inspectorSection, status)

	return {
		element: root,
		selectPart,
		flashPart,
		sync,
		dispose: () => {
			controller.abort()
			for (const timer of flashTimers.values()) {
				clearTimeout(timer)
			}
			flashTimers.clear()
			root.remove()
		}
	}
}