import { defineConfig } from "@playwright/test"

const baseURL = "http://127.0.0.1:4191"

/** Plays the drums through real Web Audio. `vitest` covers everything that needs no sound. */
export default defineConfig({
	testDir: "./tests/rendered",
	reporter: process.env.CI ? [["list"], ["github"]] : "list",
	use: { baseURL },
	projects: [{ name: "chromium", use: { browserName: "chromium" } }],
	webServer: {
		// Run directly: `pnpm exec` can reinstall the whole workspace first.
		command: "node node_modules/vite/bin/vite.js . --host 127.0.0.1 --port 4191 --strictPort",
		url: baseURL + "/tests/rendered/index.html",
		reuseExistingServer: !process.env.CI
	}
})