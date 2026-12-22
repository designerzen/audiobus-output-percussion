import type { PercussionKitSnapshot } from "../percussion-types.ts"
import type { DrumKitGuiOptions } from "./drum-kit-gui.ts"

export interface KitState {
	options: DrumKitGuiOptions
	kit?: PercussionKitSnapshot
}

const LIMIT = 100

/** Undo and redo over whole-kit snapshots, one entry per settled edit. */
export class KitHistory {
	private readonly entries: string[]
	private index = 0

	constructor(
		private readonly capture: () => KitState,
		private readonly restore: (state: KitState) => void
	) {
		this.entries = [JSON.stringify(capture())]
	}

	get canUndo(): boolean {
		return this.index > 0
	}

	get canRedo(): boolean {
		return this.index < this.entries.length - 1
	}

	/** Returns whether anything changed since the last entry. */
	record(): boolean {
		const entry = JSON.stringify(this.capture())
		if (entry === this.entries[this.index]) {
			return false
		}
		this.entries.splice(this.index + 1, Infinity, entry)
		if (this.entries.length > LIMIT) {
			this.entries.shift()
		}
		this.index = this.entries.length - 1
		return true
	}

	undo(): boolean {
		return this.canUndo && this.move(-1)
	}

	redo(): boolean {
		return this.canRedo && this.move(1)
	}

	private move(by: number): true {
		this.index += by
		this.restore(JSON.parse(this.entries[this.index]) as KitState)
		return true
	}
}