import { bundle } from "@remotion/bundler";
import {
	openBrowser,
	selectComposition,
	renderStill,
} from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import timeline from "../storyboard/timeline.json" with { type: "json" };
import browserExecutable from "./browser.cjs";

mkdirSync("previews", { recursive: true });
const frames = [105, 254, 450, 552, 688, 845];
const serveUrl = await bundle({ entryPoint: resolve("src/index.ts") });
const puppeteerInstance = await openBrowser("chrome", {
	browserExecutable,
});
try {
	const options = { serveUrl, puppeteerInstance };
	const composition = await selectComposition({ ...options, id: timeline.id });
	for (const prop of ["width", "height", "fps", "durationInFrames"])
		assert.equal(composition[prop], timeline[prop]);
	for (const [i, frame] of frames.entries()) {
		await renderStill({
			...options,
			composition,
			frame,
			output: `previews/shot-${i}.png`,
		});
		console.log("Inspected metadata, rendered frame", frame);
	}
	execFileSync("ffmpeg", [
		"-v",
		"error",
		"-y",
		"-i",
		"previews/shot-%d.png",
		"-vf",
		"scale=270:480,tile=3x2",
		"-frames:v",
		"1",
		"previews/contact.png",
	]);
} finally {
	await puppeteerInstance.close({ silent: true });
}
