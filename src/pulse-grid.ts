/**
 * A pulse grid places musical steps by counting clock pulses rather than by
 * adding up durations, so playback cannot drift from an external clock whose
 * tempo is only ever an estimate.
 */
export interface PulseGrid {
	/** Position of the pulse that has just arrived. */
	pulse: number
	/** Seconds between pulses. */
	pulseDuration: number
	pulsesPerBeat: number
}

// A step this late is still worth playing. Transport start always is: its first
// step falls on the very pulse that announces it.
export const PULSE_GRID_LATE_SECONDS = 0.05
export const PULSE_GRID_SAFETY_SECONDS = 0.003

/** Audio time of `target`, measured from the pulse that sounds at `tickAt`. */
export const getPulseTime = (grid: Readonly<PulseGrid>, tickAt: number, target: number): number =>
	tickAt + (target - grid.pulse) * grid.pulseDuration

/** First beat boundary that falls on or after a pulse position. */
export const getBeatPulseFrom = (grid: Readonly<PulseGrid>, pulse = grid.pulse): number =>
	Math.ceil(pulse / grid.pulsesPerBeat - 1e-6) * grid.pulsesPerBeat + 0

/** Where a sequence joins the grid without repeating what it already scheduled. */
export const getJoiningPulse = (
	grid: Readonly<PulseGrid>,
	tickAt: number,
	scheduledUntil?: number
): number => {
	const pulsesAhead =
		typeof scheduledUntil === "number" && Number.isFinite(scheduledUntil)
			? Math.max(0, (scheduledUntil - tickAt) / grid.pulseDuration)
			: 0
	return getBeatPulseFrom(grid, grid.pulse + pulsesAhead)
}

/** True when the position counter moved from under a sequence so it must join again. */
export const hasLostPulseGrid = (
	grid: Readonly<PulseGrid>,
	nextPulse: number,
	stepPulses: number
): boolean => nextPulse - grid.pulse > grid.pulsesPerBeat * 2 + stepPulses
