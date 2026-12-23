/** What a machine's converters and output stage do to the whole kit. */
export interface KitCharacter {
	/** Converter word length. */
	readonly bits?: number
	/** Spaces the converter's steps by loudness, as the 8-bit companding machines did. */
	readonly companded?: boolean
	/** Highest frequency the output passes, in Hz. */
	readonly bandwidth?: number
	/** Output stage saturation. 1 is gentle, 4 is broken. */
	readonly drive?: number
}

/** The bus is scaled into the curve by this much, so hits louder than full scale survive. */
export const CHARACTER_HEADROOM = 2

const CURVE_POINTS = 32769
const MU = 255

const quantise = (value: number, bits: number, companded: boolean) => {
	const levels = 2 ** (bits - 1)
	if (!companded) {
		return Math.round(value * levels) / levels
	}
	const position = Math.log1p((MU * Math.abs(value)) / CHARACTER_HEADROOM) / Math.log1p(MU)
	const stepped = Math.round(position * levels) / levels
	return (Math.sign(value) * CHARACTER_HEADROOM * Math.expm1(stepped * Math.log1p(MU))) / MU
}

/** Wave shaper curve covering plus and minus `CHARACTER_HEADROOM`. Silence stays silent. */
export function createCharacterCurve({
	bits,
	companded = false,
	drive
}: Readonly<KitCharacter>): Float32Array<ArrayBuffer> {
	const curve = new Float32Array(CURVE_POINTS)
	const middle = (CURVE_POINTS - 1) / 2
	for (let index = 0; index < CURVE_POINTS; index++) {
		let value = ((index - middle) / middle) * CHARACTER_HEADROOM
		if (drive) {
			value = Math.tanh(value * drive) / Math.sqrt(drive)
		}
		curve[index] = (bits ? quantise(value, bits, companded) : value) / CHARACTER_HEADROOM
	}
	return curve
}