import { vi } from "vitest"

/** An AudioContext that records what is scheduled on it. */
export function createMockContext() {
	const parameter = () => ({
		value: 0,
		setValueAtTime: vi.fn(),
		linearRampToValueAtTime: vi.fn(),
		exponentialRampToValueAtTime: vi.fn(),
		setTargetAtTime: vi.fn(),
		cancelScheduledValues: vi.fn()
	})
	const node = () => ({ connect: vi.fn(), disconnect: vi.fn() })
	const sources: Array<
		ReturnType<typeof node> & {
			frequency: ReturnType<typeof parameter>
			start: ReturnType<typeof vi.fn>
			stop: ReturnType<typeof vi.fn>
		}
	> = []
	const context = {
		currentTime: 5,
		sampleRate: 48000,
		destination: node(),
		createGain: () => ({ ...node(), gain: parameter() }),
		createDynamicsCompressor: () => ({
			...node(),
			threshold: parameter(),
			ratio: parameter(),
			knee: parameter(),
			attack: parameter(),
			release: parameter()
		}),
		createBuffer: (_c: number, length: number) => ({
			getChannelData: () => new Float32Array(length)
		}),
		createOscillator: () => {
			const osc = {
				...node(),
				frequency: parameter(),
				start: vi.fn(),
				stop: vi.fn(),
				type: "sine"
			}
			sources.push(osc)
			return osc
		},
		createBufferSource: () => {
			const src = {
				...node(),
				frequency: parameter(),
				playbackRate: parameter(),
				buffer: null,
				start: vi.fn(),
				stop: vi.fn()
			}
			sources.push(src)
			return src
		},
		createBiquadFilter: () => ({
			...node(),
			frequency: parameter(),
			Q: parameter(),
			gain: parameter(),
			type: "highpass"
		}),
		createWaveShaper: () => ({ ...node(), curve: null, oversample: "none" }),
		createStereoPanner: () => ({ ...node(), pan: parameter() }),
		createDelay: () => ({ ...node(), delayTime: parameter() }),
		createConvolver: () => ({ ...node(), buffer: null, normalize: true })
	}
	return { context: context as unknown as AudioContext, sources }
}