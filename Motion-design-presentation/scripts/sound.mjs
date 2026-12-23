import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const read = (name) => JSON.parse(readFileSync(`storyboard/${name}.json`));
const { fps, durationInFrames, assets } = read("timeline");
const rate = 48000,
	samples = new Float32Array((rate * durationInFrames) / fps);
for (const { frame, hz } of read("beat-map")) {
	const tick = hz > 700 || frame === 0;
	const len = tick ? 0.16 : 1.2;
	const start = Math.round((frame * rate) / fps);
	for (let i = 0; i < rate * len && start + i < samples.length; i++) {
		const t = i / rate,
			phase = 2 * Math.PI * hz * t;
		const envelope = Math.min(1, i / 100) * Math.exp((-8 * t) / len);
		samples[start + i] +=
			envelope *
			(0.34 *
				Math.sin(phase + 1.6 * Math.sin(phase * 0.5) * Math.exp(-40 * t)) +
				0.08 * Math.sin(phase * 2.001) +
				0.12 * Math.sin(phase * 0.5));
	}
}
const data = Buffer.alloc(44 + samples.length * 2);
data.write("RIFF");
data.writeUInt32LE(data.length - 8, 4);
data.write("WAVEfmt ", 8);
data.writeUInt32LE(16, 16);
data.writeUInt16LE(1, 20);
data.writeUInt16LE(1, 22);
data.writeUInt32LE(rate, 24);
data.writeUInt32LE(rate * 2, 28);
data.writeUInt16LE(2, 32);
data.writeUInt16LE(16, 34);
data.write("data", 36);
data.writeUInt32LE(data.length - 44, 40);
samples.forEach((x, i) => {
	data.writeInt16LE(Math.round(31000 * Math.tanh(x)), 44 + i * 2);
});
mkdirSync("public/sfx", { recursive: true });
writeFileSync(`public/${assets[0]}`, data);
