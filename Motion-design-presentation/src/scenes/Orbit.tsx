import { AbsoluteFill, useCurrentFrame, interpolate, Easing } from "remotion";
import {
	KineticText,
	CTAButton,
	LogoReveal,
	LightSweep,
	ClickRipple,
	CursorAnimation,
	PerspectiveCard,
} from "../components";
import { ink, paper, red, lime } from "../design-system/tokens";
const ramp = (f: number, start: number, length: number) =>
	interpolate(f, [start, start + length], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
		easing: Easing.bezier(0.42, 0, 0.17, 1),
	});
const tasks = [
	"Review designs",
	"Book studio",
	"Write brief",
	"Plan launch",
	"Share notes",
];
const mono = {
	fontFamily: "Consolas, monospace",
	letterSpacing: 2,
	fontSize: 31,
	fontWeight: 500,
};
const center = { alignItems: "center", justifyContent: "center" };
function Mark({ size = 90, angle = 0 }: { size?: number; angle?: number }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 100 100"
			role="img"
			aria-label="Orbit mark"
		>
			<circle cx="50" cy="50" r="30" fill="currentColor" />
			<g transform={`rotate(${-38 + angle} 50 50)`}>
				<ellipse
					cx="50"
					cy="50"
					rx="48"
					ry="18"
					stroke="currentColor"
					strokeWidth="3"
					fill="none"
				/>
				<circle cx="93" cy="42" r="8" fill={red} />
			</g>
		</svg>
	);
}
function Dot({ size = 50 }: { size?: number }) {
	return (
		<div
			style={{
				background: red,
				width: size,
				height: size,
				borderRadius: "50%",
			}}
		/>
	);
}
function Rails({ label }: { label: string }) {
	return (
		<AbsoluteFill
			style={{
				padding: "162px 80px",
				justifyContent: "space-between",
				...mono,
			}}
		>
			<div style={{ display: "flex", alignItems: "center", gap: 22 }}>
				<Mark size={62} />
				ORBIT <span style={{ marginLeft: "auto" }}>{label}</span>
			</div>
			<div
				style={{
					borderTop: "2px solid",
					paddingTop: 20,
					display: "flex",
					justifyContent: "space-between",
				}}
			>
				<span>WORKSPACE</span>
				<span>✳</span>
			</div>
		</AbsoluteFill>
	);
}
export function Hook() {
	const f = useCurrentFrame(),
		p = ramp(f, 0, 15),
		exit = ramp(f, 128, 22);
	return (
		<AbsoluteFill style={{ background: paper, ...center }}>
			<AbsoluteFill style={{ opacity: p * (1 - exit) }}>
				<Rails label="01 / 03" />
				<div
					style={{
						position: "absolute",
						left: 75,
						top: 465,
						fontSize: 279,
						letterSpacing: -22,
						lineHeight: 1.02,
						fontWeight: 800,
						transform: `translateY(${-160 * exit}px)`,
					}}
				>
					{["Too", "many", "tabs?"].map((word, i) => (
						<div key={word}>
							<KineticText delay={i * 24} duration={31}>
								{word}
							</KineticText>
						</div>
					))}
				</div>
			</AbsoluteFill>
			<div
				style={{
					transform: `translate(${320 * p * (1 - exit)}px,${-314 * p * (1 - exit)}px)`,
				}}
			>
				<Dot size={50 + 90 * p * (1 - exit)} />
			</div>
		</AbsoluteFill>
	);
}
export function Clutter() {
	const f = useCurrentFrame(),
		out = ramp(f, 114, 32);
	return (
		<AbsoluteFill style={{ background: paper, ...center }}>
			{tasks.map((task, i) => {
				const p = ramp(f, i * 22, 22) * (1 - out);
				return (
					<div
						key={task}
						style={{
							position: "absolute",
							background: [ink, lime, "white", red, ink][i],
							color: i === 0 || i === 4 ? paper : ink,
							width: 800,
							height: 420,
							border: `4px solid ${ink}`,
							borderRadius: 34,
							boxShadow: `0 18px 0 ${ink}`,
							transform: `translate(${(i % 2 ? 95 : -70) * p}px,${(i - 2) * 218 * p}px) rotate(${[-9, 9, -4, 6, -5][i] * p}deg) scale(${p})`,
						}}
					>
						<div
							style={{
								...mono,
								padding: "26px 40px",
								borderBottom: "3px solid",
								display: "flex",
								justifyContent: "space-between",
							}}
						>
							<span>● ● ●</span>0{i + 1} / INBOX
						</div>
						<div
							style={{ fontSize: 85, padding: "36px 42px", letterSpacing: -5 }}
						>
							{task}
						</div>
						{[550, 360].map((w) => (
							<div
								key={w}
								style={{
									margin: "12px 44px",
									height: 14,
									width: w,
									opacity: 0.35,
									background: "currentColor",
								}}
							/>
						))}
					</div>
				);
			})}
			<div style={{ opacity: 1 - ramp(f, 0, 9) + out }}>
				<Dot />
			</div>
		</AbsoluteFill>
	);
}
const order = [1, 3, 0, 2, 4];
export function Dashboard() {
	const f = useCurrentFrame(),
		intro = ramp(f, 12, 62),
		push = ramp(f, 180, 51),
		press = ramp(f, 247, 5) - ramp(f, 252, 11),
		done = ramp(f, 354, 15),
		out = ramp(f, 396, 24);
	return (
		<AbsoluteFill style={{ background: paper, ...center }}>
			<AbsoluteFill
				style={{
					background: ink,
					clipPath: `circle(${ramp(f, 0, 34) * 75}% at center)`,
					color: paper,
				}}
			>
				<Rails label={f < 180 ? "02 / 03" : "03 / 03"} />
			</AbsoluteFill>
			<div style={{ position: "absolute", opacity: 1 - intro }}>
				<Dot size={50 + intro * 950} />
			</div>
			<div
				style={{
					opacity: intro,
					transform: `scale(${(0.25 + 0.75 * intro + 0.08 * push) * (1 - out)})`,
				}}
			>
				<PerspectiveCard duration={156} angle={32}>
					<div
						style={{
							position: "relative",
							boxSizing: "border-box",
							width: 888,
							height: 1190,
							background: paper,
							borderRadius: 60,
							overflow: "hidden",
							padding: 54,
						}}
					>
						<div
							style={{
								display: "flex",
								alignItems: "center",
								fontSize: 72,
								letterSpacing: -5,
								gap: 10,
							}}
						>
							<Mark angle={180 * (1 - intro)} />
							Orbit<span style={{ marginLeft: "auto", ...mono }}>● LIVE</span>
						</div>
						<div style={{ marginTop: 65, ...mono }}>PROJECT / 01</div>
						<div style={{ fontSize: 100, letterSpacing: -7, marginBottom: 40 }}>
							Launch week
						</div>
						{tasks.map((task, i) => {
							const p = ramp(f, 274 + order[i] * 12, 33);
							return (
								<div
									key={task}
									style={{
										position: "absolute",
										top: 410 + 112 * (i + p * (order[i] - i)),
										left: 54,
										width: 780,
										display: "flex",
										alignItems: "center",
										gap: 22,
										height: 96,
										borderRadius: 22,
										background: p > 0.5 ? "white" : "#EAE8DF",
										fontSize: 45,
										letterSpacing: -1.8,
										transform: `translateX(${(i % 2 ? 1 : -1) * 35 * Math.sin(p * Math.PI)}px)`,
										zIndex: p > 0 && p < 1 ? 1 : 0,
									}}
								>
									<div
										style={{
											width: 56,
											height: 56,
											borderRadius: 16,
											background: p > 0.5 ? lime : paper,
											marginLeft: 20,
											textAlign: "center",
											fontSize: 36,
										}}
									>
										{p > 0.5 ? order[i] + 1 : "·"}
									</div>
									{task}
									<span
										style={{
											marginLeft: "auto",
											marginRight: 25,
											...mono,
											opacity: p,
										}}
									>
										{["MON", "TUE", "WED", "THU", "FRI"][order[i]]}
									</span>
								</div>
							);
						})}
						<div
							style={{
								position: "absolute",
								top: 1010,
								left: 54,
								width: 780,
								height: 122,
								borderRadius: 65,
								background: done > 0.5 ? lime : red,
								display: "flex",
								...center,
								fontSize: 52,
								letterSpacing: -2,
								transform: `scale(${1 - 0.06 * press})`,
							}}
						>
							{done > 0.5 ? "Organized ✓" : "Organize ↗"}
						</div>
						<LightSweep delay={46} duration={82} />
					</div>
					<div style={{ opacity: ramp(f, 193, 18) * (1 - ramp(f, 267, 24)) }}>
						<CursorAnimation
							from={[955, 850]}
							to={[590, 1070]}
							delay={197}
							duration={51}
						/>
					</div>
					<ClickRipple x={590} y={1070} delay={252} duration={24} />
				</PerspectiveCard>
			</div>
		</AbsoluteFill>
	);
}
export function Signature() {
	const f = useCurrentFrame(),
		out = ramp(f, 149, 27);
	return (
		<AbsoluteFill style={{ background: paper, ...center }}>
			<AbsoluteFill
				style={{
					background: ink,
					clipPath: `circle(${75 * (1 - ramp(f, 0, 25))}% at center)`,
				}}
			/>
			<AbsoluteFill style={{ ...center, opacity: 1 - out }}>
				<LogoReveal delay={6} duration={38}>
					<div
						style={{
							display: "flex",
							alignItems: "center",
							fontSize: 215,
							letterSpacing: -16,
						}}
					>
						<Mark size={254} angle={360 * ramp(f, 7, 70)} />
						Orbit
					</div>
				</LogoReveal>
				<KineticText
					delay={32}
					style={{ fontSize: 79, letterSpacing: -5, marginTop: 48 }}
				>
					Everything in its place.
				</KineticText>
				<CTAButton
					delay={78}
					style={{
						marginTop: 115,
						background: red,
						color: ink,
						fontSize: 56,
						letterSpacing: -2,
					}}
				>
					Try Orbit ↗
				</CTAButton>
			</AbsoluteFill>
			<div style={{ opacity: out }}>
				<Dot />
			</div>
		</AbsoluteFill>
	);
}
