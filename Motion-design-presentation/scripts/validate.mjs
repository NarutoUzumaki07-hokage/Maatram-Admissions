import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";

const read = (name) =>
	JSON.parse(readFileSync(`storyboard/${name}.json`, "utf8"));
const { id, width, height, fps, durationInFrames, assets } = read("timeline");
const shots = read("storyboard");
const beats = read("beat-map");
assert(
	id.trim() &&
		[width, height, fps, durationInFrames].every(
			(n) => Number.isInteger(n) && n > 0,
		),
);
assert(Array.isArray(shots) && Array.isArray(beats) && beats.length);
let next = 0;
for (const { name, action, start, end } of shots) {
	assert(
		name.trim() &&
			action.trim() &&
			start === next &&
			Number.isInteger(end) &&
			end > start,
		`Invalid shot ${name} at frame ${next}`,
	);
	next = end;
}
assert.equal(next, durationInFrames, "Shot coverage");
let last = -1;
for (const { frame, hz } of beats) {
	assert(
		Number.isInteger(frame) &&
			frame > last &&
			frame < durationInFrames &&
			Number.isFinite(hz) &&
			hz > 0 &&
			hz < 12000,
		`Invalid cue at frame ${frame}`,
	);
	last = frame;
}
assert(Array.isArray(assets) && assets.length);
for (const asset of assets) {
	assert(
		typeof asset === "string" &&
			!asset.split(/[\\/]/).includes("..") &&
			!/^[/\\]|:/.test(asset),
	);
	const info = statSync(`public/${asset}`);
	assert(info.isFile() && info.size, `Empty or invalid asset ${asset}`);
}
console.log(
	`${id} – ${shots.length} shots, ${beats.length} cues, ${assets.length} assets checked`,
);

const file = process.argv[2];
if (file) {
	const { streams, format } = JSON.parse(
		execFileSync("ffprobe", [
			"-v",
			"error",
			"-count_frames",
			"-show_streams",
			"-show_format",
			"-of",
			"json",
			"-i",
			file,
		]),
	);
	const video = streams.find((s) => s.codec_type === "video");
	const audio = streams.find((s) => s.codec_type === "audio");
	const scale = basename(file) === "draft.mp4" ? 0.5 : 1;
	assert(format.format_name.split(",").includes("mp4"));
	assert.equal(video?.codec_name, "h264");
	assert.equal(audio?.codec_name, "aac");
	assert.equal(video.width, width * scale);
	assert.equal(video.height, height * scale);
	assert(["yuv420p", "yuvj420p"].includes(video.pix_fmt), video.pix_fmt);
	assert.equal(Number(video.nb_read_frames), durationInFrames);
	const [num, den] = video.avg_frame_rate.split("/").map(Number);
	assert.equal(num / den, fps);
	assert(audio.channels > 0 && Number(audio.sample_rate) > 0);
	assert(
		Math.abs(audio.start_time - video.start_time) <= 1 / fps,
		"Stream start offset",
	);
	for (const stream of [video, audio, format]) {
		assert(
			Math.abs(stream.duration - durationInFrames / fps) <= 2 / fps,
			"Duration mismatch",
		);
	}

	const rate = 48000;
	const raw = execFileSync(
		"ffmpeg",
		[
			"-v",
			"error",
			"-xerror",
			"-i",
			file,
			"-map",
			"0:v:0",
			"-f",
			"null",
			"-",
			"-map",
			"0:a:0",
			"-ar",
			String(rate),
			"-ac",
			"1",
			"-f",
			"s16le",
			"pipe:1",
		],
		{ maxBuffer: 2 * rate * (durationInFrames / fps + 1) },
	);
	const pcm = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
	// shortcut: isolated transients in Orbit, use reference correlation for continuous music.
	const offsets = beats.map(({ frame }) => {
		const start = Math.max(0, Math.round(((frame - 3) * rate) / fps));
		const window = pcm.subarray(start, Math.round(((frame + 3) * rate) / fps));
		const peak = window.reduce((p, n) => Math.max(p, Math.abs(n)), 0);
		assert(peak > 300, `Silent cue at frame ${frame}`);
		const onset = start + window.findIndex((n) => Math.abs(n) >= peak * 0.5);
		const offset = Math.abs((onset * fps) / rate - frame);
		assert(
			offset <= 1,
			`Cue at frame ${frame} off by ${offset.toFixed(2)} frames`,
		);
		return offset;
	});
	console.log(
		`${file} decoded ${video.width}×${video.height} ${fps}fps ${video.nb_read_frames} frames H.264/AAC ${audio.sample_rate}Hz, max onset error ${Math.max(...offsets).toFixed(2)} frames`,
	);
}
