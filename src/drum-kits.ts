import { defineKit, type DrumKitDefinition } from "./kit-builder.ts"
import { CLASSIC_KITS } from "./kits/classic-machines.ts"
import { MODERN_KITS } from "./kits/modern-machines.ts"
import { MORE_KITS } from "./kits/more-machines.ts"
import { STYLE_KITS } from "./kits/styles.ts"

const STUDIO_DEFAULT = defineKit(
	"default",
	"Studio",
	"Studio default",
	"Every drum as its own preset",
	() => ({})
)

/** Every kit, grouped by maker in the order the picker shows them. */
export const DRUM_KIT_PRESETS = Object.freeze([
	STUDIO_DEFAULT,
	...CLASSIC_KITS,
	...MORE_KITS,
	...MODERN_KITS,
	...STYLE_KITS
])

export type DrumKitPresetId = (typeof DRUM_KIT_PRESETS)[number]["id"]
export type DrumKitPreset = DrumKitDefinition<DrumKitPresetId>

export const DEFAULT_DRUM_KIT_PRESET: DrumKitPresetId = "default"

const DRUM_KIT_PRESETS_BY_ID = new Map<string, DrumKitPreset>(
	DRUM_KIT_PRESETS.map((preset) => [preset.id, preset])
)

/** Kits by maker, in library order. */
export const DRUM_KIT_GROUPS: ReadonlyArray<{
	readonly maker: string
	readonly kits: readonly DrumKitPreset[]
}> = Object.freeze(
	[...new Set(DRUM_KIT_PRESETS.map(({ maker }) => maker))].map((maker) => ({
		maker,
		kits: DRUM_KIT_PRESETS.filter((kit) => kit.maker === maker)
	}))
)

export function isDrumKitPresetId(value: unknown): value is DrumKitPresetId {
	return typeof value === "string" && DRUM_KIT_PRESETS_BY_ID.has(value)
}

export function getDrumKitPreset(id: string = DEFAULT_DRUM_KIT_PRESET): DrumKitPreset {
	return DRUM_KIT_PRESETS_BY_ID.get(id) ?? DRUM_KIT_PRESETS_BY_ID.get(DEFAULT_DRUM_KIT_PRESET)!
}