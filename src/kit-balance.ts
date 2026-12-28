import { KIT_BALANCE, KIT_BALANCE_PARTS, SHARED_BALANCE } from "./level-trims.ts"

const COLUMNS = new Map(KIT_BALANCE_PARTS.map((part, index) => [part, index]))

/** Decibels that set a kit's drum against its kick, as a mixed kit would have it. */
export function getPartBalance(kit: string, part: string): number {
	const column = COLUMNS.get(part)
	return (column === undefined ? SHARED_BALANCE[part] : KIT_BALANCE[kit]?.[column]) ?? 0
}