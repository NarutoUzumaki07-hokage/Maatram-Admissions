import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
const shots = JSON.parse(readFileSync("storyboard/storyboard.json"));
const frames = shots
	.slice(1)
	.flatMap(({ start }) => [-2, -1, 0, 1, 2].map((offset) => start + offset));
frames.push(0, 1, 2, shots.at(-1).end - 2, shots.at(-1).end - 1);
frames.sort((a, b) => a - b);
mkdirSync("previews", { recursive: true });
const select = frames.map((frame) => `eq(n,${frame})`).join("+");
execFileSync("ffmpeg", [
	"-v",
	"error",
	"-y",
	"-i",
	process.argv[2] ?? "output/draft.mp4",
	"-vf",
	`select='${select}',scale=144:256,tile=5x${shots.length}`,
	"-frames:v",
	"1",
	"previews/cuts.png",
]);
console.log("Cut sheet in frame order", frames);
