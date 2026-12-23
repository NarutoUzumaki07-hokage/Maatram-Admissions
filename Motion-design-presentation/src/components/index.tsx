import { Children, type ReactNode, type CSSProperties } from "react";
import {
	Audio,
	Sequence,
	useCurrentFrame,
	useVideoConfig,
	spring,
	interpolate,
	Easing,
} from "remotion";
import { presets } from "../animations/presets";
type Timing = { delay?: number; duration?: number };
type Box = Timing & { children: ReactNode; style?: CSSProperties };
type Text = Timing & { text: string; step?: number };
export function useProgress({ delay = 0, duration = 30 }: Timing = {}) {
	return interpolate(useCurrentFrame(), [delay, delay + duration], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
		easing: Easing.bezier(0.35, 0, 0.15, 1),
	});
}
export function KineticText({
	children,
	style,
	delay = 0,
	duration = 36,
	preset = "editorial",
}: Box & { preset?: keyof typeof presets }) {
	const { fps } = useVideoConfig();
	const p = spring({
		frame: useCurrentFrame() - delay,
		fps,
		config: presets[preset],
		durationInFrames: duration,
	});
	return (
		<span
			style={{
				display: "inline-block",
				opacity: Math.min(1, p * 3),
				transform: `translateY(${(1 - p) * 85}%)`,
				...style,
			}}
		>
			{children}
		</span>
	);
}
export function StaggerGroup({
	children,
	delay = 0,
	duration,
	step = 6,
}: Box & { step?: number }) {
	return (
		<>
			{Children.map(children, (child, i) => (
				<KineticText delay={delay + i * step} duration={duration}>
					{child}
				</KineticText>
			))}
		</>
	);
}
export const WordReveal = ({ text, ...timing }: Text) => (
	<StaggerGroup {...timing}>
		{text.split(" ").map((word, i) => (
			// biome-ignore lint/suspicious/noArrayIndexKey: each slot has fixed timing and words can repeat.
			<span key={i} style={{ marginRight: ".24em" }}>
				{word}
			</span>
		))}
	</StaggerGroup>
);
export const CharacterReveal = ({ text, ...timing }: Text) => (
	<StaggerGroup {...timing}>
		{Array.from(text, (c, i) => (
			// biome-ignore lint/suspicious/noArrayIndexKey: repeated glyphs occupy fixed animation slots.
			<span key={i}>{c === " " ? "\u00a0" : c}</span>
		))}
	</StaggerGroup>
);
export function MaskReveal({ children, style, ...t }: Box) {
	return (
		<div
			style={{
				...style,
				clipPath: `inset(0 ${100 - 100 * useProgress(t)}% 0 0)`,
			}}
		>
			{children}
		</div>
	);
}
export function CounterAnimation({
	from = 0,
	to,
	...t
}: Timing & { from?: number; to: number }) {
	return <>{Math.round(from + (to - from) * useProgress(t))}</>;
}
export function AnimatedGradient({
	colors,
	lightweight = false,
	...t
}: Timing & { colors: string[]; lightweight?: boolean }) {
	const p = useProgress(t);
	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				background: lightweight
					? colors[0]
					: `linear-gradient(${90 + 150 * p}deg,${colors.join(",")})`,
			}}
		/>
	);
}
type Point = [number, number];
export function CursorAnimation({
	from,
	to,
	...t
}: Timing & { from: Point; to: Point }) {
	const p = useProgress(t);
	return (
		<svg
			aria-label="Pointer"
			role="img"
			width="80"
			height="96"
			viewBox="0 0 80 96"
			style={{
				position: "absolute",
				left: from[0] + p * (to[0] - from[0]),
				top: from[1] + p * (to[1] - from[1]),
			}}
		>
			<path
				d="M5 5 L68 49 39 53 22 82Z"
				fill="#111"
				stroke="white"
				strokeWidth="6"
				strokeLinejoin="round"
			/>
		</svg>
	);
}
export function ClickRipple({ x, y, ...t }: Timing & { x: number; y: number }) {
	const p = useProgress(t);
	return (
		<div
			style={{
				position: "absolute",
				left: x - 90,
				top: y - 90,
				width: 180,
				height: 180,
				boxSizing: "border-box",
				border: "6px solid currentColor",
				borderRadius: "50%",
				opacity: p === 0 ? 0 : 1 - p,
				transform: `scale(${p})`,
			}}
		/>
	);
}
export function CameraZoom({
	children,
	from = 1,
	to = 1.15,
	style,
	...t
}: Box & { from?: number; to?: number }) {
	return (
		<div
			style={{
				...style,
				transform: `scale(${from + (to - from) * useProgress(t)})`,
			}}
		>
			{children}
		</div>
	);
}
export function CameraPan({
	children,
	x = 0,
	y = 0,
	style,
	...t
}: Box & { x?: number; y?: number }) {
	const p = useProgress(t);
	return (
		<div style={{ ...style, transform: `translate(${x * p}px,${y * p}px)` }}>
			{children}
		</div>
	);
}
export function ParallaxLayers({
	children,
	depth = 40,
	...t
}: Box & { depth?: number }) {
	return (
		<>
			{Children.map(children, (child, i) => (
				<CameraPan
					{...t}
					style={{ position: "absolute", inset: 0 }}
					x={depth * (i + 1)}
				>
					{child}
				</CameraPan>
			))}
		</>
	);
}
export function PerspectiveCard({
	children,
	angle = 28,
	style,
	...t
}: Box & { angle?: number }) {
	return (
		<div
			style={{
				...style,
				transform: `perspective(1600px) rotateX(${angle * (1 - useProgress(t))}deg)`,
			}}
		>
			{children}
		</div>
	);
}
export function FloatingCard({
	children,
	style,
	delay = 0,
	duration = 180,
}: Box) {
	const frame = useCurrentFrame();
	return (
		<div
			style={{
				...style,
				transform: `translateY(${12 * Math.sin((2 * Math.PI * Math.max(0, frame - delay)) / duration)}px)`,
			}}
		>
			{children}
		</div>
	);
}
export function DeviceMockup({ children, style }: Box) {
	return (
		<div
			style={{
				border: "14px solid #181818",
				borderRadius: 64,
				overflow: "hidden",
				...style,
			}}
		>
			{children}
		</div>
	);
}
export function ProductShowcase({
	children,
	lightweight = false,
	...t
}: Box & { lightweight?: boolean }) {
	return (
		<CameraZoom {...t} from={0.78} to={1}>
			<PerspectiveCard {...t} angle={lightweight ? 0 : 28}>
				{children}
			</PerspectiveCard>
		</CameraZoom>
	);
}
export function LogoReveal({ children, style, ...t }: Box) {
	const p = useProgress(t);
	return (
		<div
			style={{
				...style,
				opacity: p,
				transform: `scale(${0.68 + 0.32 * p}) rotate(${-20 * (1 - p)}deg)`,
			}}
		>
			{children}
		</div>
	);
}
export function CTAButton({ children, style, ...t }: Box) {
	return (
		<KineticText
			{...t}
			style={{
				background: "black",
				color: "white",
				borderRadius: 999,
				padding: "24px 54px",
				...style,
			}}
		>
			{children}
		</KineticText>
	);
}
export function AnimatedChart({ values, ...t }: Timing & { values: number[] }) {
	const p = useProgress(t),
		max = Math.max(1, ...values);
	return (
		<div style={{ display: "flex", alignItems: "end", gap: 8, height: "100%" }}>
			{values.map((v, i) => (
				<div
					// biome-ignore lint/suspicious/noArrayIndexKey: the column position identifies the bar as values change.
					key={i}
					style={{
						flex: 1,
						height: `${(p * 100 * v) / max}%`,
						background: "currentColor",
					}}
				/>
			))}
		</div>
	);
}
export function SVGPathDraw({
	d,
	viewBox,
	...t
}: Timing & { d: string; viewBox: string }) {
	return (
		<svg aria-hidden="true" viewBox={viewBox}>
			<path
				d={d}
				pathLength={1}
				strokeDasharray={1}
				strokeDashoffset={1 - useProgress(t)}
				fill="none"
				stroke="currentColor"
			/>
		</svg>
	);
}
export function LightSweep(t: Timing) {
	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				background: `linear-gradient(115deg,transparent 35%,#ffffff59,transparent 65%)`,
				transform: `translateX(${useProgress(t) * 200 - 100}%)`,
				pointerEvents: "none",
			}}
		/>
	);
}
export function SceneTransition({ children, style, ...t }: Box) {
	return (
		<div
			style={{
				...style,
				clipPath: `circle(${useProgress(t) * 75}% at center)`,
			}}
		>
			{children}
		</div>
	);
}
export function AudioCue({
	src,
	delay = 0,
	volume = 1,
}: Timing & { src: string; volume?: number }) {
	return (
		<Sequence from={delay} layout="none">
			<Audio src={src} volume={volume} />
		</Sequence>
	);
}
