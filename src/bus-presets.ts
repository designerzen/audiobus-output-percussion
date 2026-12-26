import type { DrumCompressorSettings } from "./drum-compressor.ts"
import type { MasterToneSettings, PercussionRoomSettings } from "./percussion-types.ts"

export const DEFAULT_PERCUSSION_ROOM: Readonly<PercussionRoomSettings> = Object.freeze({
	kitSend: 0,
	size: 0.42,
	tone: 0.2,
	preDelay: 0.012
})

export const DEFAULT_MASTER_TONE: Readonly<MasterToneSettings> = Object.freeze({
	lowGain: 0,
	midGain: 0,
	highGain: 0,
	busDrive: 0,
	bitDepth: 16,
	bandwidth: 20000
})

export function sanitizePercussionRoom(
	patch: Readonly<Partial<PercussionRoomSettings>>,
	current: Readonly<PercussionRoomSettings> = DEFAULT_PERCUSSION_ROOM
): PercussionRoomSettings {
	const next: PercussionRoomSettings = { ...current }
	if (typeof patch.kitSend === "number" && Number.isFinite(patch.kitSend)) {
		next.kitSend = Math.min(1, Math.max(0, patch.kitSend))
	}
	if (typeof patch.size === "number" && Number.isFinite(patch.size)) {
		next.size = Math.min(3.5, Math.max(0.15, patch.size))
	}
	if (typeof patch.tone === "number" && Number.isFinite(patch.tone)) {
		next.tone = Math.min(1, Math.max(-1, patch.tone))
	}
	if (typeof patch.preDelay === "number" && Number.isFinite(patch.preDelay)) {
		next.preDelay = Math.min(0.08, Math.max(0, patch.preDelay))
	}
	return next
}

export function sanitizeMasterTone(
	patch: Readonly<Partial<MasterToneSettings>>,
	current: Readonly<MasterToneSettings> = DEFAULT_MASTER_TONE
): MasterToneSettings {
	const next: MasterToneSettings = { ...current }
	if (typeof patch.lowGain === "number" && Number.isFinite(patch.lowGain)) {
		next.lowGain = Math.min(12, Math.max(-12, patch.lowGain))
	}
	if (typeof patch.midGain === "number" && Number.isFinite(patch.midGain)) {
		next.midGain = Math.min(12, Math.max(-12, patch.midGain))
	}
	if (typeof patch.highGain === "number" && Number.isFinite(patch.highGain)) {
		next.highGain = Math.min(12, Math.max(-12, patch.highGain))
	}
	if (typeof patch.busDrive === "number" && Number.isFinite(patch.busDrive)) {
		next.busDrive = Math.min(1, Math.max(0, patch.busDrive))
	}
	if (typeof patch.bitDepth === "number" && Number.isFinite(patch.bitDepth)) {
		next.bitDepth = Math.round(Math.min(16, Math.max(4, patch.bitDepth)))
	}
	if (typeof patch.bandwidth === "number" && Number.isFinite(patch.bandwidth)) {
		next.bandwidth = Math.min(20000, Math.max(2000, patch.bandwidth))
	}
	return next
}

export interface RoomPreset {
	readonly id: string
	readonly title: string
	readonly snareReverb: number
	readonly room: Readonly<PercussionRoomSettings>
}

export const ROOM_PRESETS: readonly RoomPreset[] = Object.freeze([
	{
		id: "dry",
		title: "Dry Studio",
		snareReverb: 0,
		room: { kitSend: 0, size: 0.35, tone: 0.1, preDelay: 0.008 }
	},
	{
		id: "tight-booth",
		title: "Tight Drum Booth",
		snareReverb: 0.22,
		room: { kitSend: 0.16, size: 0.32, tone: -0.15, preDelay: 0.006 }
	},
	{
		id: "live-room",
		title: "Live Wood Room",
		snareReverb: 0.35,
		room: { kitSend: 0.28, size: 0.78, tone: 0.15, preDelay: 0.014 }
	},
	{
		id: "gated-80s",
		title: "80s Big Room",
		snareReverb: 0.58,
		room: { kitSend: 0.32, size: 1.15, tone: 0.45, preDelay: 0.026 }
	},
	{
		id: "dub-chamber",
		title: "Dub Chamber",
		snareReverb: 0.65,
		room: { kitSend: 0.22, size: 2.1, tone: -0.3, preDelay: 0.038 }
	},
	{
		id: "warehouse",
		title: "Dark Warehouse",
		snareReverb: 0.48,
		room: { kitSend: 0.42, size: 2.6, tone: -0.55, preDelay: 0.022 }
	},
	{
		id: "bright-plate",
		title: "Bright Plate",
		snareReverb: 0.44,
		room: { kitSend: 0.18, size: 1.45, tone: 0.72, preDelay: 0.004 }
	}
])

export interface MasterTonePreset {
	readonly id: string
	readonly title: string
	readonly tone: Readonly<MasterToneSettings>
}

export const MASTER_TONE_PRESETS: readonly MasterTonePreset[] = Object.freeze([
	{
		id: "clean",
		title: "Flat / Kit Native",
		tone: { ...DEFAULT_MASTER_TONE }
	},
	{
		id: "punchy-console",
		title: "Punchy Console",
		tone: { lowGain: 3.5, midGain: -1.5, highGain: 2.5, busDrive: 0.22, bitDepth: 16, bandwidth: 20000 }
	},
	{
		id: "warm-tape",
		title: "Warm Analog Tape",
		tone: { lowGain: 2.5, midGain: 0.5, highGain: -1.5, busDrive: 0.45, bitDepth: 16, bandwidth: 15500 }
	},
	{
		id: "sub-club",
		title: "Club Sub Weight",
		tone: { lowGain: 6, midGain: -2, highGain: 1.5, busDrive: 0.18, bitDepth: 16, bandwidth: 20000 }
	},
	{
		id: "crisp-air",
		title: "Crisp Modern Air",
		tone: { lowGain: 1.5, midGain: -1, highGain: 4.5, busDrive: 0.12, bitDepth: 16, bandwidth: 20000 }
	},
	{
		id: "sp-12bit",
		title: "12-Bit Sampler Crunch",
		tone: { lowGain: 2, midGain: 1.5, highGain: -1, busDrive: 0.35, bitDepth: 12, bandwidth: 11500 }
	},
	{
		id: "lofi-cassette",
		title: "Lo-Fi Cassette",
		tone: { lowGain: 2, midGain: 1, highGain: -4.5, busDrive: 0.62, bitDepth: 10, bandwidth: 7200 }
	},
	{
		id: "crushed-8bit",
		title: "8-Bit Grit",
		tone: { lowGain: 1, midGain: 3, highGain: -2, busDrive: 0.72, bitDepth: 8, bandwidth: 8500 }
	}
])

export interface CompressorPreset {
	readonly id: string
	readonly title: string
	readonly settings: Readonly<DrumCompressorSettings>
}

export const COMPRESSOR_PRESETS: readonly CompressorPreset[] = Object.freeze([
	{
		id: "balanced",
		title: "Balanced Kit",
		settings: {
			compressorEnabled: true,
			compressorThreshold: -18,
			compressorRatio: 4,
			compressorKnee: 12,
			compressorAttack: 0.01,
			compressorRelease: 0.15,
			compressorMakeupGain: 0
		}
	},
	{
		id: "ssl-punch",
		title: "Bus Punch (Slow Attack)",
		settings: {
			compressorEnabled: true,
			compressorThreshold: -16,
			compressorRatio: 4,
			compressorKnee: 6,
			compressorAttack: 0.03,
			compressorRelease: 0.1,
			compressorMakeupGain: 3
		}
	},
	{
		id: "parallel-smash",
		title: "Aggressive Smash",
		settings: {
			compressorEnabled: true,
			compressorThreshold: -30,
			compressorRatio: 10,
			compressorKnee: 4,
			compressorAttack: 0.004,
			compressorRelease: 0.18,
			compressorMakeupGain: 7
		}
	},
	{
		id: "gentle-glue",
		title: "Gentle Glue",
		settings: {
			compressorEnabled: true,
			compressorThreshold: -12,
			compressorRatio: 2,
			compressorKnee: 18,
			compressorAttack: 0.02,
			compressorRelease: 0.22,
			compressorMakeupGain: 1
		}
	},
	{
		id: "off",
		title: "Bypass",
		settings: {
			compressorEnabled: false,
			compressorThreshold: -18,
			compressorRatio: 4,
			compressorKnee: 12,
			compressorAttack: 0.01,
			compressorRelease: 0.15,
			compressorMakeupGain: 0
		}
	}
])
