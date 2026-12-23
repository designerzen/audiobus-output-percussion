import { CORE_DRUM_PADS, createDrumKitGui } from "../index.ts"
import { createGroovePlayer } from "./groove.ts"
import { createDemoKit } from "./kit.ts"

const PAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "q", "w"]
const TEXT_FIELD = "input, textarea, select, [contenteditable]"

const kit = createDemoKit()
const gui = createDrumKitGui({
	synth: kit.synth,
	padKeys: PAD_KEYS,
	getOptions: () => ({ ...kit.options }),
	configure: kit.configure,
	triggerPart: (part, _note, velocity) => kit.play(part, velocity),
	onConfigChanged: kit.onChange
})
const groove = createGroovePlayer(kit)
// Choose a kit, then a groove, then play: the page follows that order.
gui.element.querySelector(".ds-bar")!.after(groove.element)
document.getElementById("studio")!.append(gui.element)

/** The Voice Lab links here with a drum already chosen, such as `#voice=cowbell`. */
const openLinkedVoice = () => {
	const voice = new URLSearchParams(location.hash.slice(1)).get("voice")
	if (voice) {
		gui.selectPart(voice)
	}
}
openLinkedVoice()
window.addEventListener("hashchange", openLinkedVoice)

window.addEventListener("keydown", (event) => {
	const typing = event
		.composedPath()
		.some((target) => target instanceof Element && target.matches(TEXT_FIELD))
	if (event.repeat || typing || event.ctrlKey || event.metaKey || event.altKey) {
		return
	}
	const pad = CORE_DRUM_PADS[PAD_KEYS.indexOf(event.key.toLowerCase())]
	if (pad) {
		gui.selectPart(pad.part)
		void kit.play(pad.part, event.shiftKey ? 127 : 100)
	} else if (event.key === " " && document.activeElement === document.body) {
		event.preventDefault()
		groove.toggle()
	}
})