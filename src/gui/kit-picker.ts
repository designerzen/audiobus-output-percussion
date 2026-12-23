import {
	DRUM_KIT_GROUPS,
	DRUM_KIT_PRESETS,
	getDrumKitPreset,
	isDrumKitPresetId,
	type DrumKitPresetId
} from "../drum-kits.ts"
import { createSearchSelect, installStyle, make, type ChoiceControl } from "./gadgets.ts"
import { EVENT_CLICK } from "./gui-events.ts"

const KIT_PICKER_STYLE = `
.kit-picker { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 0.25rem; align-items: end; min-inline-size: 0; }
.kit-picker > .kit-step {
	min-inline-size: var(--control-height, 44px); min-block-size: var(--control-height, 44px); margin: 0; padding: 0;
	font: inherit; font-size: 1.25rem; line-height: 1; color: inherit; background: none; box-shadow: none; transform: none;
	border: 1px solid color-mix(in oklab, currentColor 55%, transparent); border-radius: 6px; cursor: pointer;
}
.kit-picker > .kit-step:hover { background: color-mix(in oklab, currentColor 12%, transparent); }
/* Host pages stretch bare buttons and inputs, which would push the arrow onto its own line. */
.kit-picker ag-combobox .combobox-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
.kit-picker ag-combobox ui-combobox-trigger > button { inline-size: var(--control-height, 44px); min-inline-size: 0; margin: 0; }
.kit-picker > .kit-about { grid-column: 1 / -1; margin: 0; font-size: 0.8125rem; line-height: 1.4; }
`

/** Every kit by maker. Typing a maker, a machine or a sound ("gritty", "chip") finds it. */
export function createKitPicker(
	selected: string,
	change: (id: DrumKitPresetId) => void
): ChoiceControl {
	installStyle("kit-picker-style", KIT_PICKER_STYLE)
	let current = getDrumKitPreset(selected)
	const about = make("p", "kit-about")
	const show = (id: string) => {
		current = getDrumKitPreset(id)
		about.textContent = current.description
	}
	show(selected)
	const choose = (id: string) => {
		if (isDrumKitPresetId(id) && id !== current.id) {
			show(id)
			change(id)
		}
	}
	const picker = createSearchSelect(
		"Kit",
		DRUM_KIT_GROUPS.map(({ maker, kits }) => ({
			name: maker,
			choices: kits.map(({ id, title, description }) => ({
				name: title,
				value: id,
				keywords: [maker, description, id]
			}))
		})),
		selected,
		choose,
		{ placeholder: "Search kits and machines", empty: "No kit matches that." }
	)
	const createStep = (label: string, arrow: string, by: number) => {
		const button = make("button", "kit-step", arrow)
		button.type = "button"
		button.setAttribute("aria-label", label)
		button.addEventListener(EVENT_CLICK, () => {
			const count = DRUM_KIT_PRESETS.length
			const index = DRUM_KIT_PRESETS.findIndex(({ id }) => id === current.id)
			const { id } = DRUM_KIT_PRESETS[(index + by + count) % count]
			choose(id)
			picker.set(id)
		})
		return button
	}
	return {
		element: make(
			"div",
			"kit-picker",
			picker.element,
			createStep("Previous kit", "‹", -1),
			createStep("Next kit", "›", 1),
			about
		),
		set(id) {
			show(id)
			picker.set(current.id)
		}
	}
}