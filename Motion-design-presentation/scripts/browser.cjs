const { existsSync, readdirSync } = require("node:fs");
const { join } = require("node:path");

// Reuse a local Playwright shell when Remotion's browser download is unavailable.
const cache = join(process.env.LOCALAPPDATA || "", "ms-playwright");
module.exports =
	process.env.STUDIO_BROWSER ||
	(process.platform === "win32" && process.env.LOCALAPPDATA && existsSync(cache)
		? readdirSync(cache)
				.filter((name) => /^chromium_headless_shell-\d+$/.test(name))
				.sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
				.map((name) =>
					join(
						cache,
						name,
						"chrome-headless-shell-win64",
						"chrome-headless-shell.exe",
					),
				)
				.find((path) => existsSync(path))
		: undefined);
