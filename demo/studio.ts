import {
	CORE_DRUM_PADS,
	createDrumKitGui,
	DEFAULT_DRUM_KIT_PRESET,
	DEFAULT_PERCUSSION_PANNING_PRESET,
	DRUM_GROOVES,
	DrumBreakPlayer,
	PercussionSynth,
	type DrumKitPresetId,
	type PercussionPanningPresetId
} from "../index.ts"

let audioContext: AudioContext | undefined
let synth: PercussionSynth | undefined
let analyser: AnalyserNode | undefined

const options = {
	volume: 0.72,
	tuning: 0,
	decay: 1,
	snareReverb: 0.2,
	panningPreset: DEFAULT_PERCUSSION_PANNING_PRESET as PercussionPanningPresetId,
	kitPreset: DEFAULT_DRUM_KIT_PRESET as DrumKitPresetId
}

function ensureAudio(): { context: AudioContext; synth: PercussionSynth; analyser: AnalyserNode } {
	if (!audioContext) {
		audioContext = new AudioContext()
		analyser = audioContext.createAnalyser()
		analyser.fftSize = 1024
		analyser.connect(audioContext.destination)
		synth = new PercussionSynth(audioContext, analyser)
		synth.setVolume(options.volume)
		synth.setSnareReverb(options.snareReverb)
		synth.setPanningPreset(options.panningPreset)
		synth.setKitPreset(options.kitPreset)
		startScope(analyser)
	}
	if (audioContext.state === "suspended") {
		void audioContext.resume()
	}
	return { context: audioContext, synth: synth!, analyser: analyser! }
}

const configTarget = new EventTarget()
const gui = createDrumKitGui({
	get synth() {
		return ensureAudio().synth
	},
	getOptions: () => ({ ...options }),
	configure: (patch) => {
		Object.assign(options, patch)
		if (synth) {
			synth.setVolume(options.volume)
			synth.setSnareReverb(options.snareReverb)
			synth.setPanningPreset(options.panningPreset)
			synth.setKitPreset(options.kitPreset)
		}
		configTarget.dispatchEvent(new Event("change"))
	},
	triggerPart: (part, _note, velocity) => {
		const { context, synth: activeSynth } = ensureAudio()
		activeSynth.trigger({
			part,
			velocity: Math.min(1, velocity / 127),
			triggerAt: context.currentTime,
			lengthScale: options.decay,
			tuningNote: 69 + 12 * Math.log2(42 / 440) + options.tuning
		})
	},
	onConfigChanged: (listener, signal) => {
		configTarget.addEventListener("change", listener, { signal })
	}
})

document.getElementById("studio-mount")!.append(gui.element)

// Groove audition transport
const playBtn = document.getElementById("play-toggle") as HTMLButtonElement
const fillBtn = document.getElementById("fill-btn") as HTMLButtonElement
const grooveSelect = document.getElementById("groove-select") as HTMLSelectElement
const bpmRange = document.getElementById("bpm-range") as HTMLInputElement
const bpmOut = document.getElementById("bpm-out") as HTMLOutputElement
const feelRange = document.getElementById("feel-range") as HTMLInputElement
const feelOut = document.getElementById("feel-out") as HTMLOutputElement
const swingRange = document.getElementById("swing-range") as HTMLInputElement
const swingOut = document.getElementById("swing-out") as HTMLOutputElement
const stepLeds = document.getElementById("step-leds") as HTMLDivElement

const leds: HTMLDivElement[] = []
for (let i = 0; i < 16; i++) {
	const led = document.createElement("div")
	led.className = i % 4 === 0 ? "step-led beat" : "step-led"
	stepLeds.append(led)
	leds.push(led)
}

for (const name of Object.keys(DRUM_GROOVES)) {
	const opt = document.createElement("option")
	opt.value = name
	opt.textContent = name.replaceAll("-", " ")
	if (name === "funky-drummer") {
		opt.selected = true
	}
	grooveSelect.append(opt)
}

bpmRange.addEventListener("input", () => {
	bpmOut.textContent = bpmRange.value
})
feelRange.addEventListener("input", () => {
	feelOut.textContent = `${Math.round(Number(feelRange.value) * 100)}%`
})
swingRange.addEventListener("input", () => {
	swingOut.textContent = `${Math.round(Number(swingRange.value) * 100)}%`
})

const player = new DrumBreakPlayer()
let playing = false
let step = 0
let nextStepAt = 0
let timer: ReturnType<typeof setInterval> | undefined

const scheduleTick = () => {
	if (!playing || !audioContext || !synth) {
		return
	}
	const bpm = Number(bpmRange.value) || 112
	const groove = DRUM_GROOVES[grooveSelect.value] ?? DRUM_GROOVES["funky-drummer"]
	const stepsPerBeat =
		(groove.stepsPerBar ?? 16) / (((groove.meter?.[0] ?? 4) * 4) / (groove.meter?.[1] ?? 4))
	const stepDuration = 60 / bpm / stepsPerBeat
	while (nextStepAt < audioContext.currentTime + 0.1) {
		const hits = player.render({ step, bpm, triggerAt: nextStepAt, stepDuration }, groove, {
			energy: 0.72,
			density: 0.7,
			tension: 0.4,
			fillChance: 0.35,
			chaos: 0.15,
			activityResponse: 0.35,
			rapidPercussion: true,
			tuningNote: 36 + options.tuning,
			muteKick: false,
			muteSnare: false,
			muteHat: false,
			muteClap: false,
			feel: Number(feelRange.value),
			swing: Number(swingRange.value)
		})
		for (const hit of hits) {
			synth.trigger({ ...hit, lengthScale: (hit.lengthScale ?? 1) * options.decay })
			gui.flashPart(hit.part)
		}
		const activeLed = step % 16
		leds.forEach((el, idx) => el.classList.toggle("active", idx === activeLed))
		step++
		nextStepAt += stepDuration
	}
}

playBtn.addEventListener("click", () => {
	const { context } = ensureAudio()
	playing = !playing
	playBtn.textContent = playing ? "Stop Groove" : "Play Groove"
	if (playing) {
		player.reset()
		step = 0
		nextStepAt = context.currentTime + 0.03
		timer = setInterval(scheduleTick, 25)
	} else {
		if (timer) {
			clearInterval(timer)
			timer = undefined
		}
		synth?.allNotesOff()
		leds.forEach((el) => el.classList.remove("active"))
	}
})

fillBtn.addEventListener("click", () => player.requestFill())

// Export / Import kit JSON
document.getElementById("export-btn")!.addEventListener("click", () => {
	const snapshot = ensureAudio().synth.exportPreset()
	const json = JSON.stringify(snapshot, null, 2)
	const blob = new Blob([json], { type: "application/json" })
	const url = URL.createObjectURL(blob)
	const a = document.createElement("a")
	a.href = url
	a.download = `drum-kit-${snapshot.kitPreset}.json`
	a.click()
	setTimeout(() => URL.revokeObjectURL(url), 1000)
})

document.getElementById("import-btn")!.addEventListener("click", () => {
	const raw = window.prompt("Paste exported Drum Kit JSON:")
	if (!raw) {
		return
	}
	try {
		const parsed = JSON.parse(raw)
		const active = ensureAudio().synth
		active.importPreset(parsed)
		options.kitPreset = active.getKitPreset()
		options.panningPreset = active.getPanningPreset()
		options.snareReverb = active.getSnareReverb()
		gui.sync()
	} catch {
		window.alert("Invalid JSON preset.")
	}
})

// Keyboard shortcuts (1-9, 0, Q, W) for the 12 core pads
const KEY_BINDINGS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "q", "w"]
window.addEventListener("keydown", (event) => {
	if (
		event.repeat ||
		event.target instanceof HTMLInputElement ||
		event.target instanceof HTMLSelectElement
	) {
		return
	}
	const idx = KEY_BINDINGS.indexOf(event.key.toLowerCase())
	const pad = CORE_DRUM_PADS[idx]
	if (!pad) {
		return
	}
	const { context, synth: activeSynth } = ensureAudio()
	activeSynth.trigger({
		part: pad.part,
		velocity: 0.9,
		triggerAt: context.currentTime,
		lengthScale: options.decay,
		tuningNote: 69 + 12 * Math.log2(42 / 440) + options.tuning
	})
	gui.selectPart(pad.part)
	gui.flashPart(pad.part)
})

function startScope(node: AnalyserNode): void {
	const canvas = document.getElementById("scope") as HTMLCanvasElement
	const ctx = canvas.getContext("2d")
	if (!ctx) {
		return
	}
	const data = new Uint8Array(node.fftSize)
	const draw = () => {
		requestAnimationFrame(draw)
		node.getByteTimeDomainData(data)
		ctx.fillStyle = "#080a0f"
		ctx.fillRect(0, 0, canvas.width, canvas.height)
		ctx.strokeStyle = "#f97316"
		ctx.lineWidth = 2
		ctx.beginPath()
		const stepX = canvas.width / data.length
		for (let i = 0; i < data.length; i++) {
			const y = (data[i] / 255) * canvas.height
			if (i === 0) {
				ctx.moveTo(0, y)
			} else {
				ctx.lineTo(i * stepX, y)
			}
		}
		ctx.stroke()
	}
	draw()
}