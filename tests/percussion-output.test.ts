// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest"
import { createDrumKitGui, PercussionSynth } from "../index.ts"

function createMockContext() {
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
			type: "highpass"
		}),
		createWaveShaper: () => ({ ...node(), curve: null, oversample: "none" }),
		createStereoPanner: () => ({ ...node(), pan: parameter() }),
		createDelay: () => ({ ...node(), delayTime: parameter() }),
		createConvolver: () => ({ ...node(), buffer: null, normalize: true })
	}
	return { context: context as unknown as AudioContext, sources }
}

describe("audiobus-output-percussion", () => {
	it("supports real-time per-voice customization, mute/solo, and preset snapshot round-trip", () => {
		const { context, sources } = createMockContext()
		const synth = new PercussionSynth(context)

		synth.setVoiceCustomization("kick", { sineEnd: 55, tuning: 12, level: 1.2, decay: 1.5 })
		synth.trigger({ part: "kick", velocity: 0.8, triggerAt: 6 })
		expect(sources[0].frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(
			110,
			expect.any(Number)
		)

		// Mute suppresses hits; solo suppresses non-solo voices.
		const countBeforeMute = sources.length
		synth.setVoiceCustomization("kick", { mute: true })
		synth.trigger({ part: "kick", velocity: 1, triggerAt: 6.1 })
		expect(sources.length).toBe(countBeforeMute)

		synth.setVoiceCustomization("kick", { mute: false })
		synth.setVoiceCustomization("snare", { solo: true })
		synth.trigger({ part: "kick", velocity: 1, triggerAt: 6.2 })
		expect(sources.length).toBe(countBeforeMute)
		synth.trigger({ part: "snare", velocity: 1, triggerAt: 6.2 })
		expect(sources.length).toBeGreaterThan(countBeforeMute)

		// Export / import snapshot preserves kit and voice customizations.
		synth.setKitPreset("909")
		synth.setSnareReverb(0.35)
		const snapshot = synth.exportPreset()
		expect(snapshot.kitPreset).toBe("909")
		expect(snapshot.voices.kick.sineEnd).toBe(55)

		const restored = new PercussionSynth(context)
		restored.importPreset(snapshot)
		expect(restored.getKitPreset()).toBe("909")
		expect(restored.getSnareReverb()).toBe(0.35)
		expect(restored.getVoiceCustomization("kick").sineEnd).toBe(55)

		synth.destroy()
		restored.destroy()
	})

	it("renders the real-time Drum Studio GUI, selects voices, and disposes cleanly", () => {
		const { context } = createMockContext()
		const synth = new PercussionSynth(context)
		const triggerPart = vi.fn()
		const configure = vi.fn()
		const gui = createDrumKitGui({
			synth,
			getOptions: () => ({
				volume: 0.6,
				channel: 0,
				tuning: 0,
				decay: 1,
				snareReverb: 0.2,
				panningPreset: "modern",
				kitPreset: "default"
			}),
			configure,
			triggerPart
		})
		document.body.append(gui.element)
		const pads = gui.element.querySelectorAll<HTMLButtonElement>('button[title*="(MIDI "]')
		expect(pads).toHaveLength(12)
		pads[1].click()
		expect(triggerPart).toHaveBeenCalledWith("snare", 38, 100)
		expect(gui.element.textContent).toContain("Voice Customizer — Snare")
		gui.dispose()
		expect(gui.element.isConnected).toBe(false)
		synth.destroy()
	})
})