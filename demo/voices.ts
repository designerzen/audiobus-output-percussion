import {
	DRUM_KIT_PRESETS,
	GENERAL_MIDI_PERCUSSION_NOTES,
	PERCUSSION_PANNING_PRESETS,
	PercussionSynth,
	type DrumKitPresetId,
	type PercussionPanningPresetId
} from "../index.ts"

let context: AudioContext | undefined
let synth: PercussionSynth | undefined
let analyser: AnalyserNode | undefined

const kitSelect = document.getElementById("lab-kit") as HTMLSelectElement
const panSelect = document.getElementById("lab-pan") as HTMLSelectElement
const tuningRange = document.getElementById("lab-tuning") as HTMLInputElement
const tuningOut = document.getElementById("lab-tuning-out") as HTMLOutputElement
const decayRange = document.getElementById("lab-decay") as HTMLInputElement
const decayOut = document.getElementById("lab-decay-out") as HTMLOutputElement
const stopBtn = document.getElementById("lab-stop") as HTMLButtonElement
const grid = document.getElementById("voice-grid") as HTMLElement

for (const preset of DRUM_KIT_PRESETS) {
	const opt = document.createElement("option")
	opt.value = preset.id
	opt.textContent = preset.title
	kitSelect.append(opt)
}
for (const preset of PERCUSSION_PANNING_PRESETS) {
	const opt = document.createElement("option")
	opt.value = preset.id
	opt.textContent = preset.title
	panSelect.append(opt)
}

function ensureAudio() {
	if (!context) {
		context = new AudioContext()
		analyser = context.createAnalyser()
		analyser.fftSize = 1024
		analyser.connect(context.destination)
		synth = new PercussionSynth(context, analyser)
		synth.setVolume(0.75)
		synth.setSnareReverb(0.2)
		startScope(analyser)
	}
	if (context.state === "suspended") {
		void context.resume()
	}
	return { context, synth: synth! }
}

kitSelect.addEventListener("change", () => {
	ensureAudio().synth.setKitPreset(kitSelect.value as DrumKitPresetId)
})
panSelect.addEventListener("change", () => {
	ensureAudio().synth.setPanningPreset(panSelect.value as PercussionPanningPresetId)
})
tuningRange.addEventListener("input", () => {
	tuningOut.textContent = tuningRange.value
})
decayRange.addEventListener("input", () => {
	decayOut.textContent = `${Number(decayRange.value).toFixed(1)}×`
})
stopBtn.addEventListener("click", () => synth?.allNotesOff())

for (const [part, note] of Object.entries(GENERAL_MIDI_PERCUSSION_NOTES)) {
	const card = document.createElement("article")
	card.className = "voice-card"
	const heading = document.createElement("h3")
	heading.textContent = part.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())
	const meta = document.createElement("small")
	meta.textContent = `MIDI ${note}`
	heading.append(meta)

	const row = document.createElement("div")
	row.className = "drum-studio-actions"
	for (const [label, velocity] of [
		["Soft", 0.35],
		["Med", 0.72],
		["Loud", 1]
	] as const) {
		const btn = document.createElement("button")
		btn.type = "button"
		btn.className = label === "Loud" ? "btn primary" : "btn"
		btn.textContent = label
		btn.addEventListener("click", () => {
			const { context: ctx, synth: active } = ensureAudio()
			active.trigger({
				part,
				velocity,
				triggerAt: ctx.currentTime,
				lengthScale: Number(decayRange.value),
				tuningNote: 69 + 12 * Math.log2(42 / 440) + Number(tuningRange.value)
			})
		})
		row.append(btn)
	}
	card.append(heading, row)
	grid.append(card)
}

function startScope(node: AnalyserNode): void {
	const canvas = document.getElementById("lab-scope") as HTMLCanvasElement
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
		ctx.strokeStyle = "#38bdf8"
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