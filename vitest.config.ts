import { defineConfig } from "vitest/config"

export default defineConfig({
	test: {
		environment: "node",
		// `tests/rendered` plays real audio in a browser: `pnpm test:rendered`.
		include: ["tests/*.test.ts"]
	}
})