const STYLE_ID = "audiobus-percussion-gui-style"

/**
 * Colours come from the host's `--col-*` tokens. Each drum family adds one hue through
 * `--ds-hue`, shared by its pad, its waveform, its fader and its sliders.
 */
const GUI_CSS = `
.drum-studio {
	--ds-surface: var(--col-surface-sunken, #14161a);
	--ds-card: var(--col-surface-raised, #1f2227);
	--ds-text: var(--col-fg, #f3f4f6);
	--ds-muted: var(--col-muted, #b3b8c2);
	--ds-line: var(--col-line, #3a3f48);
	--ds-line-strong: var(--col-line-strong, #8b919d);
	--ds-accent: var(--col-accent, #ffb454);
	--ds-on-accent: var(--col-on-accent, #14161a);
	--ds-target: max(44px, var(--control-height, 44px));
	--ds-radius: var(--radius-md, 10px);
	--ds-radius-small: var(--radius-sm, 6px);
	--ag-surface: var(--ds-surface);
	--ag-surface-muted: var(--ds-card);
	--ag-text: var(--ds-text);
	--ag-text-muted: var(--ds-muted);
	--ag-border: var(--ds-line);
	--ag-control-border: var(--ds-line-strong);
	--ag-track: var(--ds-surface);
	--ag-accent: var(--ds-accent);
	--ag-accent-soft: color-mix(in oklab, var(--ds-accent) 16%, transparent);
	--ag-on-accent: var(--ds-on-accent);
	--ag-font-body: var(--font-ui, system-ui, sans-serif);
	--ag-font-heading: var(--ag-font-body);
	--ag-radius-control: var(--ds-radius-small);
	--ag-step-size: var(--ds-target);
	container: drum-studio / inline-size;
	box-sizing: border-box;
	inline-size: 100%;
	color: var(--ds-text);
	font-family: var(--ag-font-body);
	line-height: 1.4;
}
.drum-studio *, .drum-studio *::before, .drum-studio *::after { box-sizing: border-box; }
.drum-studio [hidden] { display: none !important; }
.drum-studio .sr-only { position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; margin: 0; }
.drum-studio :focus-visible { outline: var(--focus-ring-width, 2px) solid var(--focus-ring, var(--ds-accent)); outline-offset: var(--focus-ring-offset, 2px); }
.drum-studio [data-hue] {
	--ds-voice: light-dark(oklch(47% 0.13 var(--ds-hue)), oklch(80% 0.13 var(--ds-hue)));
	--ds-on-voice: light-dark(oklch(99% 0 0), oklch(16% 0.02 var(--ds-hue)));
}
.ds-layout { display: grid; gap: 0.75rem; padding: 0.75rem; }
.ds-card { background: var(--ds-card); border: 1px solid var(--ds-line); border-radius: var(--ds-radius); padding: 0.85rem; min-inline-size: 0; }

.ds-bar { display: grid; gap: 0.85rem 1.25rem; align-items: start; grid-template-columns: minmax(0, 1fr); }
.ds-bar-actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; align-items: center; padding-block-start: 0.75rem; border-block-start: 1px solid var(--ds-line); }
.ds-cluster { display: flex; flex-wrap: wrap; gap: 0.5rem; }
/* Just under the width where the slider becomes one row, so every label stays above its track. */
.ds-output { display: grid; gap: 0.35rem; min-inline-size: 0; max-inline-size: 21.9rem; }
/* The kit is the biggest decision on the page, so it reads first. */
.drum-studio .kit-picker input { block-size: var(--ds-target); padding-block: 0; font-size: 1.125rem; font-weight: 650; }
.drum-studio .kit-picker .kit-about { color: var(--ds-muted); }
.ds-status { flex: 1 1 6rem; min-inline-size: 0; font-size: 0.8125rem; color: var(--ds-muted); }
.ds-meter { position: relative; block-size: 6px; border-radius: 3px; background: var(--ds-surface); overflow: hidden; }
.ds-meter > span { position: absolute; inset: 0; clip-path: inset(0 100% 0 0); background: linear-gradient(90deg, var(--ds-accent) 78%, var(--col-danger, #ff6b5e) 92%); }

.ds-button {
	appearance: none; font: inherit; font-size: 0.875rem; font-weight: 550; cursor: pointer;
	min-block-size: var(--ds-target); min-inline-size: var(--ds-target); padding: 0.4rem 0.85rem;
	color: var(--ds-text); background: var(--ds-surface);
	border: 1px solid var(--ds-line-strong); border-radius: var(--ds-radius-small);
}
.ds-button:hover:not(:disabled, [aria-disabled="true"]) { border-color: var(--ds-accent); }
.ds-button:active:not(:disabled, [aria-disabled="true"]) { transform: translateY(1px); }
.ds-button[aria-disabled="true"], .ds-button:disabled { cursor: default; color: var(--ds-muted); border-style: dashed; border-color: var(--ds-line); }
.ds-button.quiet { background: none; border-color: transparent; color: var(--ds-muted); }
.ds-button.quiet:hover:not(:disabled, [aria-disabled="true"]) { color: var(--ds-text); background: var(--ds-surface); }
.ds-button.quiet[aria-disabled="true"] { border-color: transparent; opacity: 0.55; }
.ds-file, .ds-file ui-file-input { display: block; }
/* The gadgets style their buttons in a cascade layer, which any host rule for \`button\` beats. */
.drum-studio :is(ag-toggle, ag-file, ag-select, ag-tabs) button {
	margin: 0; font: inherit; font-size: 0.875rem; font-weight: 550; box-shadow: none; transform: none;
	min-block-size: var(--ds-target); min-inline-size: var(--ds-target); padding: 0.4rem 0.85rem;
	color: var(--ds-text); background: var(--ds-surface);
	border: 1px solid var(--ds-line-strong); border-radius: var(--ds-radius-small);
}
.drum-studio :is(ag-toggle, ag-file, ag-select) button:hover { border-color: var(--ag-accent); }
.drum-studio ag-select button { display: flex; justify-content: space-between; align-items: center; inline-size: 100%; font-size: 1rem; font-weight: 400; text-align: start; }
.drum-studio ag-select label { font-size: 0.875rem; font-weight: 550; }
.drum-studio ag-combobox label { font-size: 0.875rem; font-weight: 550; }
.drum-studio ag-combobox ui-combobox-trigger > button {
	margin: 0; box-shadow: none; transform: none; color: var(--ds-text); background: var(--ds-surface);
	border: 1px solid var(--ds-line-strong); border-radius: var(--ds-radius-small);
}
.drum-studio ag-combobox ui-combobox-trigger > button:hover { border-color: var(--ag-accent); }
.drum-studio ag-toggle button[aria-pressed="true"] { color: var(--ag-on-accent); background: var(--ag-accent); border-color: var(--ag-accent); }
.drum-studio ag-tabs ui-tabs-tab > button { padding: 0.6rem 1rem; margin-block-end: -1px; color: var(--ds-muted); background: none; border: 0; border-block-end: 3px solid transparent; border-radius: 0; }
.drum-studio ag-tabs ui-tabs-tab > button:hover { color: var(--ds-text); }
.drum-studio ag-tabs ui-tabs-tab > button[aria-selected="true"] { color: var(--ds-accent); border-block-end-color: var(--ds-accent); font-weight: 650; }

.ds-main { display: grid; gap: 0.75rem; align-items: start; }
.ds-pads[hidden] + .ds-editor { grid-column: 1 / -1; }
.ds-pads { display: grid; gap: 0.75rem; }
.ds-hint { margin: 0; font-size: 0.8125rem; color: var(--ds-muted); }
.ds-pad-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(6.25rem, 1fr)); gap: 0.5rem; }
.ds-pad {
	--ds-hit: 0;
	appearance: none; position: relative; isolation: isolate; overflow: hidden; cursor: pointer; font: inherit; text-align: start;
	min-block-size: max(5.75rem, var(--ds-target)); padding: 0.55rem 0.6rem; margin: 0;
	display: flex; flex-direction: column; justify-content: space-between; align-items: stretch;
	color: var(--ds-text); background: color-mix(in oklab, var(--ds-voice) 9%, var(--ds-surface));
	border: 1px solid color-mix(in oklab, var(--ds-voice) 40%, var(--ds-line)); border-radius: var(--ds-radius);
	touch-action: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent;
}
.ds-pad::before { content: ""; position: absolute; inset: 0; z-index: -1; background: var(--ds-voice); opacity: 0; transition: opacity 320ms ease-out; }
.ds-pad[data-active="true"]::before { opacity: calc(0.1 + var(--ds-hit) * 0.3); transition-duration: 0ms; }
.ds-pad:hover { border-color: var(--ds-voice); }
.ds-pad[data-selected="true"] { background: color-mix(in oklab, var(--ds-voice) 24%, var(--ds-surface)); border-color: var(--ds-voice); box-shadow: inset 0 0 0 1px var(--ds-voice); }
.ds-pad[data-selected="true"] .ds-pad-wave { opacity: 0.9; }
.ds-pad-name { font-size: 0.875rem; font-weight: 600; line-height: 1.2; }
.ds-pad-foot { display: flex; align-items: center; justify-content: flex-end; gap: 0.35rem; min-block-size: 1.25rem; font-size: 0.75rem; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-pad-flags { margin-inline-end: auto; display: flex; gap: 0.25rem; align-items: center; }
.ds-flag { min-inline-size: 1.2rem; padding: 0 0.25rem; text-align: center; font-size: 0.6875rem; font-weight: 700; line-height: 1.2rem; border-radius: 3px; color: var(--ds-on-voice); background: var(--ds-voice); }
.ds-flag[data-flag="edited"] { min-inline-size: 0; inline-size: 0.5rem; block-size: 0.5rem; padding: 0; border-radius: 50%; }
.ds-pad kbd { font: inherit; font-weight: 600; padding: 0 0.3rem; border: 1px solid var(--ds-line-strong); border-radius: 3px; color: var(--ds-text); }
.ds-pad-wave { position: absolute; z-index: -1; inset-inline: 0; inset-block-start: 34%; inline-size: 100%; block-size: 38%; fill: var(--ds-voice); opacity: 0.6; pointer-events: none; }
.ds-pad[data-silent="true"] .ds-pad-wave { opacity: 0.12; }
.ds-pad[data-silent="true"] .ds-pad-name { color: var(--ds-muted); text-decoration: line-through; }

.ds-editor { container: drum-editor / inline-size; }
.ds-editor ag-tabs ui-tabs-list { display: flex; flex-wrap: wrap; gap: 0.15rem; margin-block-start: -0.35rem; }
.ds-editor ui-tabs-tab { display: contents; }
.ds-editor ag-tabs ui-tabs-tab > button { flex: 1 1 auto; inline-size: auto; padding-inline: 0.45rem; }
.ds-editor :is(ag-tabs, ui-tabs, ui-tabs-panel, ag-select, ui-select, .ds-select-grid, .ds-params, .ds-preset-row, .ds-groups) { min-inline-size: 0; max-inline-size: 100%; }
.ds-editor ui-select-value { white-space: normal; overflow-wrap: anywhere; }
.drum-studio ag-segmented ui-segmented-control { display: flex; flex-wrap: wrap; min-inline-size: 0; }
.drum-studio ag-segmented ui-segmented-control-item { flex: 1 1 auto; padding-inline: 0.55rem; }
.ds-groove { display: grid; gap: 0.85rem; grid-template-columns: minmax(0,1fr); }
.ds-transport { display: grid; gap: 0.6rem; background: var(--ds-surface); padding: 0.75rem; border-radius: var(--ds-radius-small); }
.ds-transport .ds-row { justify-content: space-between; }
.ds-steps { display: flex; gap: clamp(1px, 0.6cqi, 4px); }
.ds-step { flex: 1; display: grid; gap: 3px; padding-block: 4px; border-top: 2px solid transparent; }
.ds-step[data-beat] { border-color: var(--ds-muted); }
.ds-step[data-current] { background: color-mix(in oklab, var(--ds-accent) 32%, transparent); outline: 2px solid var(--ds-accent); }
.ds-step span { block-size: 0.65rem; border-radius: 2px; background: color-mix(in oklab, var(--ds-voice) var(--strength, 0%), var(--ds-line)); }
.ds-legend { display: flex; flex-wrap: wrap; gap: 0.3rem 1rem; font-size: 0.8rem; }
.ds-legend span::before { content: ""; display: inline-block; background: var(--ds-voice); inline-size: 0.55rem; block-size: 0.55rem; margin-inline-end: 0.35rem; border-radius: 2px; }
.ds-transport .ds-fill { background: var(--ds-accent); color: var(--ds-on-accent); border-color: transparent; }
.ds-sound { display: grid; gap: 0.9rem; --ag-accent: var(--ds-voice); --ag-on-accent: var(--ds-on-voice); --ag-accent-soft: color-mix(in oklab, var(--ds-voice) 16%, transparent); }
.ds-sound-title { display: grid; gap: 0.2rem; }
.ds-sound-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.25rem 1rem; }
.ds-sound-name { margin: 0; font-size: 1.5rem; font-weight: 650; line-height: 1.15; letter-spacing: -0.01em; }
.ds-facts { margin: 0; font-size: 0.8125rem; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-wave {
	appearance: none; position: relative; display: block; inline-size: 100%; block-size: 8rem; margin: 0; padding: 0; overflow: hidden; cursor: pointer;
	color: var(--ds-text); background: linear-gradient(var(--ds-line), var(--ds-line)) center / 100% 1px no-repeat, var(--ds-surface);
	border: 1px solid var(--ds-line); border-radius: var(--ds-radius-small); touch-action: manipulation;
}
.ds-wave:hover { border-color: var(--ds-voice); }
.ds-wave svg { position: absolute; inset: 8% 0; inline-size: 100%; block-size: 84%; fill: var(--ds-voice); }
.ds-wave-cursor { position: absolute; inset-block: 0; inset-inline-start: 0; inline-size: 100%; border-inline-start: 2px solid var(--ds-text); opacity: 0; pointer-events: none; }
.ds-row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.ds-sound > .ds-row { justify-content: space-between; }
.ds-groups { display: grid; gap: 1.25rem 2rem; align-items: start; }
.ds-group { display: grid; gap: 0.6rem; padding-block-start: 0.85rem; border-block-start: 1px solid var(--ds-line); min-inline-size: 0; }
.ds-group > h4 { margin: 0; font-size: 0.875rem; font-weight: 650; color: var(--ds-text); }
.ds-params { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); gap: 0.6rem 1.25rem; align-items: start; }
.drum-studio ag-slider::part(unit) { font-size: 0.8125rem; font-weight: 600; color: var(--ds-muted); }
/* Ranges that cross zero fill outwards from it, over the position the slider writes inline. */
.drum-studio ag-slider[data-bipolar]::part(indicator) { inset-inline-start: var(--ds-fill-start) !important; inline-size: var(--ds-fill-size) !important; }
.drum-studio ag-slider[data-bipolar]::part(track)::before { content: ""; position: absolute; inset-inline-start: var(--ds-zero); inset-block: -5px; inline-size: 2px; margin-inline-start: -1px; background: var(--ds-line-strong); }
/* The steppers keep their full target but step back, so the track and its value lead. */
.drum-studio ag-slider::part(step-button) { color: var(--ds-muted); background: none; border-color: transparent; }
.drum-studio ag-slider::part(step-button):hover { color: var(--ds-text); background: var(--ds-surface); border-color: var(--ds-line-strong); }
/* Just under ag-slider's 22rem breakpoint: label and value sit above the track, so every track is the same length. */
.ds-params > ag-slider { max-inline-size: 21.9rem; }
.ds-params > [data-edited]::part(label)::after { content: ""; display: inline-block; inline-size: 0.5rem; block-size: 0.5rem; margin-inline-start: 0.4rem; border-radius: 50%; background: var(--ag-accent); }

.ds-mixer, .ds-strips { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.35rem; }
.ds-strip { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 0.75rem; padding: 0.35rem 0.5rem; border-radius: var(--ds-radius-small); --ag-accent: var(--ds-voice); --ag-on-accent: var(--ds-on-voice); }
.ds-strip[data-selected="true"] { background: color-mix(in oklab, var(--ds-voice) 10%, var(--ds-card)); }
.ds-strip ag-slider::part(label) { inline-size: 7.5rem; }
.ds-strip ag-slider::part(output) { min-inline-size: 3.25rem; }
.ds-strip-switches { display: flex; gap: 0.35rem; }

.ds-master { display: grid; gap: 0.9rem; }
.ds-tuning { display: grid; gap: 0.9rem; }
.ds-group-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; }
.ds-group-head > h4 { margin: 0; font-size: 0.875rem; font-weight: 650; color: var(--ds-text); }
.ds-preset-row { display: grid; gap: 0.35rem; max-inline-size: 26rem; }
.ds-select-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr)); gap: 0.75rem 1.25rem; align-items: start; }
.ds-field-stack { display: grid; gap: 0.35rem; min-inline-size: 0; }
.ds-about { margin: 0; font-size: 0.8125rem; line-height: 1.4; color: var(--ds-muted); }
.ds-tuning-readout { display: flex; flex-wrap: wrap; gap: 0.5rem 1.25rem; margin: 0; padding: 0.55rem 0.75rem; background: var(--ds-surface); border: 1px solid var(--ds-line); border-radius: var(--ds-radius-small); font-variant-numeric: tabular-nums; }
.ds-readout-item { display: flex; gap: 0.4rem; align-items: baseline; font-size: 0.8125rem; }
.ds-readout-item > dt { color: var(--ds-muted); font-weight: 550; }
.ds-readout-item > dd { margin: 0; color: var(--ds-text); font-weight: 650; }
.ds-pitch-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; }
.ds-button.ds-chip { padding: 0.25rem 0.65rem; font-size: 0.8125rem; }
.ds-button.ds-chip[data-current] { color: var(--ds-on-accent); background: var(--ds-accent); border-color: var(--ds-accent); }
.ds-comp .ds-params { grid-template-columns: repeat(auto-fill, minmax(min(100%, 13.5rem), 1fr)); }
.ds-comp { display: grid; gap: 1rem; align-items: start; grid-template-columns: minmax(0, 1fr); }
.ds-comp-view { display: grid; gap: 0.75rem; }
.ds-curve { display: block; inline-size: 100%; max-inline-size: 15rem; aspect-ratio: 1; background: var(--ds-surface); border: 1px solid var(--ds-line); border-radius: var(--ds-radius-small); }
.ds-curve path { fill: none; stroke: var(--ds-accent); stroke-width: 2; vector-effect: non-scaling-stroke; }
.ds-curve line { stroke: var(--ds-line-strong); stroke-width: 1; stroke-dasharray: 3 3; vector-effect: non-scaling-stroke; }
.ds-reduction { margin: 0; font-size: 0.8125rem; color: var(--ds-muted); font-variant-numeric: tabular-nums; }

@container drum-studio (max-width: 25rem) {
	.ds-layout { padding: 0.4rem; }
	.ds-card { padding: 0.55rem; }
	.ds-pad-grid { grid-template-columns: repeat(3, minmax(0,1fr)); gap: 0.35rem; }
	.ds-pad { min-block-size: max(4.75rem, var(--ds-target)); padding: 0.4rem; }
	.ds-pad-name { font-size: 0.8rem; }
	.ds-pad-wave { inset-block-start: 48%; }
	.ds-editor ag-tabs ui-tabs-tab > button { padding-inline: 0.28rem; font-size: 0.8125rem; }
	.ds-bar-actions { gap: 0.25rem; }
	.ds-bar-actions > .ds-cluster { gap: 0.2rem; }
	.ds-bar-actions .ds-button, .drum-studio .ds-bar-actions :is(ag-file,ag-toggle) button { padding-inline: 0.5rem; }
	/* Too narrow for one line, so each set of buttons fills its own. */
	.ds-row > .ds-cluster { flex: 1 1 100%; }
	.ds-row > .ds-cluster > * { flex: 1 1 0; }
	.ds-row ag-toggle button { inline-size: 100%; }
}
@container drum-studio (min-width: 40rem) {
	.ds-bar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.ds-bar > .kit-picker { grid-column: 1 / -1; }
	.ds-pad-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); }
}
@container drum-editor (min-width: 34rem) {
	.ds-groups { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.ds-groups .ds-params { grid-template-columns: minmax(0, 1fr); }
	.ds-comp { grid-template-columns: 13rem minmax(0, 1fr); }
}
@container drum-editor (max-width: 23rem) {
	.ds-strip { grid-template-columns: minmax(0, 1fr); gap: 0.25rem; }
	.ds-strip-switches > *, .ds-strip-switches button { flex: 1; inline-size: 100%; }
}
@container drum-studio (min-width: 60rem) {
	.ds-bar { grid-template-columns: minmax(0, 5fr) minmax(0, 3fr) minmax(0, 4fr); gap: 0.85rem 2rem; }
	.ds-bar > .kit-picker { grid-column: auto; }
	.ds-main { grid-template-columns: minmax(20rem, 5fr) minmax(0, 8fr); }
	.ds-pads { position: sticky; inset-block-start: 0.75rem; }
	.ds-pad-grid { grid-template-columns: repeat(auto-fill, minmax(6.75rem, 1fr)); }
}
@supports (color: color-contrast(white vs black, white)) {
	.ds-button { color: color-contrast(var(--ds-surface) vs var(--ds-text), white, black to AA); }
	.ds-pad { color: color-contrast(var(--ds-surface) vs var(--ds-text), white, black to AA); }
	.drum-studio :is(ag-toggle, ag-file, ag-select) button { color: color-contrast(var(--ds-surface) vs var(--ds-text), white, black to AA); }
	.drum-studio ag-toggle button[aria-pressed="true"] { color: color-contrast(var(--ag-accent) vs var(--ag-on-accent), white, black to AA); }
	.drum-studio ag-tabs ui-tabs-tab > button { color: color-contrast(var(--ds-card) vs var(--ds-muted), var(--ds-text), white, black to AA); }
	.drum-studio ag-tabs ui-tabs-tab > button[aria-selected="true"] { color: color-contrast(var(--ds-card) vs var(--ds-accent), var(--ds-text), white, black to AA); }
	.ds-flag { color: color-contrast(var(--ds-voice) vs var(--ds-on-voice), white, black to AA); }
	.ds-card { color: color-contrast(var(--ds-card) vs var(--ds-text), white, black to AA); }
	.ds-button.quiet { color: color-contrast(var(--ds-card) vs var(--ds-muted), var(--ds-text), white, black to AA); }
	.ds-button.quiet:hover { color: color-contrast(var(--ds-surface) vs var(--ds-text), white, black to AA); }
	.drum-studio .kit-picker .kit-about, .ds-status, .ds-hint, .ds-facts, .ds-reduction { color: color-contrast(var(--ds-card) vs var(--ds-muted), var(--ds-text), white, black to AA); }
}
@media (prefers-reduced-motion: reduce) {
	.ds-pad::before { transition-duration: 120ms; }
	.ds-button:active:not(:disabled) { transform: none; }
}
@media (forced-colors: active) {
	.ds-pad[data-selected="true"], .ds-strip[data-selected="true"] { outline: 2px solid Highlight; }
	.ds-pad[data-active="true"] { border-color: Highlight; }
	.drum-studio ag-toggle button[aria-pressed="true"], .drum-studio ag-tabs button[aria-selected="true"] { forced-color-adjust: none; color: HighlightText; background: Highlight; }
	.ds-meter { border: 1px solid ButtonText; }
	.ds-meter > span, .ds-flag { forced-color-adjust: none; background: Highlight; color: HighlightText; }
	.ds-wave svg, .ds-pad-wave { fill: CanvasText; }
}
`

export function installDrumKitStyle(): void {
	if (typeof document === "undefined" || document.getElementById(STYLE_ID)) {
		return
	}
	const style = document.createElement("style")
	style.id = STYLE_ID
	style.textContent = GUI_CSS
	document.head.append(style)
}