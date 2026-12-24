import { Composition } from "remotion";
import "@fontsource-variable/manrope/index.css";
import timeline from "../storyboard/timeline.json";
import { Orbit } from "./compositions/Orbit";
import { Maatram, seconds } from "./compositions/Maatram";
const { assets: _assets, ...metadata } = timeline;
export const Root = () => (
	<>
		<Composition
			id="Maatram"
			component={Maatram}
			width={1080}
			height={1920}
			fps={60}
			durationInFrames={seconds * 60}
		/>
		<Composition {...metadata} component={Orbit} />
	</>
);
