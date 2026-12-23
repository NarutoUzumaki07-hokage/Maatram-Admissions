import { AbsoluteFill, Sequence, staticFile } from "remotion";
import { AudioCue } from "../components";
import { Hook, Clutter, Dashboard, Signature } from "../scenes/Orbit";
import { ink } from "../design-system/tokens";
import timeline from "../../storyboard/timeline.json";
export function Orbit() {
	return (
		<AbsoluteFill
			style={{
				fontFamily: "Manrope Variable, Arial, sans-serif",
				fontWeight: 800,
				color: ink,
			}}
		>
			<Sequence name="Question" durationInFrames={150}>
				<Hook />
			</Sequence>
			<Sequence name="Windows" from={150} durationInFrames={150}>
				<Clutter />
			</Sequence>
			<Sequence name="Reveal and walkthrough" from={300} durationInFrames={420}>
				<Dashboard />
			</Sequence>
			<Sequence name="Signature" from={720} durationInFrames={180}>
				<Signature />
			</Sequence>
			<AudioCue src={staticFile(timeline.assets[0])} />
		</AbsoluteFill>
	);
}
