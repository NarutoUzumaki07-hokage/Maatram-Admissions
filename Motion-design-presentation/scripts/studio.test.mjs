import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { parse } from "yaml";
import { execFileSync } from "node:child_process";
const read = (file) => readFileSync(file, "utf8");
test("Project skills match their directories", () => {
	const names = readdirSync(".agents/skills");
	assert(names.length >= 28);
	for (const name of names) {
		const meta = parse(
			read(`.agents/skills/${name}/SKILL.md`).split(/^---\s*$/m)[1],
		);
		assert.equal(meta.name, name);
		assert(meta.description.trim());
	}
});
test("Remotion dependencies are aligned", () => {
	const { dependencies } = JSON.parse(read("package.json"));
	for (const [name, version] of Object.entries(dependencies))
		if (name.startsWith("@remotion/"))
			assert.equal(version, dependencies.remotion);
});
test("Orbit storyboard and assets", () => {
	execFileSync(process.execPath, ["scripts/validate.mjs"]);
	const scenes = JSON.parse(read("storyboard/storyboard.json"));
	assert.deepEqual(
		scenes.map((s) => s.start),
		[0, 150, 300, 480, 720],
	);
	const audio = readFileSync("public/sfx/orbit.wav");
	assert.equal(audio.readUInt32LE(40), 48000 * 15 * 2);
	assert(
		JSON.parse(read("storyboard/beat-map.json")).some((c) => c.frame === 552),
	);
});
