import { Composition } from "remotion";
import "@fontsource-variable/manrope/index.css";
import timeline from "../storyboard/timeline.json";
import { Orbit } from "./compositions/Orbit";
const { assets: _assets, ...metadata } = timeline;
export const Root = () => <Composition {...metadata} component={Orbit} />;
