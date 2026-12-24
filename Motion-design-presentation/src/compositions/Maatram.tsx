import {
	AbsoluteFill,
	Sequence,
	useCurrentFrame,
	useVideoConfig,
} from "remotion";
import { KineticText, useProgress } from "../components";

const ink = "#142040",
	lemon = "#FFDF46",
	mint = "#65EDBF",
	coral = "#FF937B",
	sky = "#96CBFF",
	paper = "#FFFEF6";
const shots = [
	[
		5,
		lemon,
		"Admission forms",
		"Is smart\nvalidation\nalone enough?",
		"Application form",
		["Required fields", "Documents", "Validation passed"],
		"A form can pass every check. What happens after that?",
		"check",
	],
	[
		6,
		sky,
		"Our study",
		"Seven stages.\nOne form.",
		"Where the form matters most",
		[
			"Student application",
			"Super admin review",
			"Tele-verification",
			"Physical verification",
		],
		"We followed the form through the four stages that rely on it most.",
		"seven",
	],
	[
		5,
		mint,
		"Student application",
		"It starts with\na student.",
		"Application form",
		["Student details", "Home address", "Supporting documents"],
		"The student fills in the form. Every reviewer builds on that same record.",
		"pen",
	],
	[
		6,
		lemon,
		"Super admin review",
		"One team sees\nall seven stages.",
		"Review file",
		["Application form", "+ OCR results", "Next up  →  Phone call"],
		"The super admin tracks every application and passes the document checks to the call team.",
		"check",
	],
	[
		6,
		sky,
		"Tele-verification admin",
		"Who can take\nthe call?",
		"Volunteer schedule",
		["Ask who’s available", "Collect time slots", "Assign calls"],
		"Before a call can happen, the admin has to match each student with an available volunteer.",
		"phone",
	],
	[
		7,
		mint,
		"Tele-verification",
		"What should\nthe next person\ncheck?",
		"Example  /  Call notes",
		["School confirmed", "Address has changed", "Visit  →  Check new address"],
		"Volunteers, including alumni, record what they verified and flag what needs a home visit.",
		"phone",
	],
	[
		6,
		coral,
		"Phone calls & home visits",
		"The wrong detail\ngets checked.",
		"Example  /  Verification",
		["School checked again", "New address unchecked"],
		"A volunteer can repeat a check and still miss the one detail that matters.",
		"miss",
	],
	[
		7,
		lemon,
		"Phone calls & home visits",
		"What does\n“Done” mean?",
		"Example  /  Two notes",
		["Too short: “Done.”", "Too long: a full transcript"],
		"A short note can leave out the next step. A long one can bury it.",
		"pen",
	],
	[
		7,
		sky,
		"Physical verification admin",
		"Who’s nearby\nand available?",
		"Home visit planning",
		["Student’s district", "Volunteer availability", "Visit assignment"],
		"The admin has to match students with volunteers by district and time.",
		"route",
	],
	[
		7,
		coral,
		"Physical verification",
		"A trip across\ntown. Or no\nvisit at all.",
		"Volunteer availability",
		["Available  →  Distant visit", "Available  →  No assignment"],
		"One volunteer may travel across the city while another gets no work. The student still needs a visit.",
		"route",
	],
	[
		6,
		mint,
		"Physical verification",
		"The notes reach\nthe panels.",
		"Example  /  Student file",
		[
			"Call: address changed",
			"Visit: address confirmed",
			"Online & offline panels",
		],
		"Physical verification volunteers add their findings for the panel reviewers.",
		"check",
	],
	[
		6,
		lemon,
		"Is smart validation enough?",
		"No. A valid form\nis just the start.",
		"Beyond validation",
		[
			"Who can take the case?",
			"What’s been verified?",
			"What still needs a check?",
		],
		"The next person needs to know what to do, where to go and when.",
		"pen",
	],
] as const;

export const seconds = shots.reduce((sum, [length]) => sum + length, 0);

type Shot = (typeof shots)[number];
const icons = {
	check: "M24 52 L43 71 L78 29",
	miss: "M28 28 L72 72 M72 28 L28 72",
	pen: "M21 78 L26 59 L67 18 L82 33 L41 74 Z M57 29 L71 43",
	phone:
		"M21 24 Q13 42 40 65 Q65 86 79 73 L82 60 L61 51 L53 61 Q40 54 34 41 L44 34 L34 15 Z",
	route:
		"M23 74 H65 C86 74 86 51 65 51 H34 C13 51 13 26 34 26 H75 M63 14 L76 26 L63 38",
	seven: "M30 24 H71 L42 78",
};
function Page({ shot, index }: { shot: Shot; index: number }) {
	const [length, color, label, title, heading, rows, copy, icon] = shot;
	const frame = useCurrentFrame();
	const { fps } = useVideoConfig();
	const enter = useProgress({ duration: 32 });
	const stamp = useProgress({ delay: 38, duration: 23 });
	const draw = useProgress({ delay: 49, duration: 35 });
	const exit = useProgress({
		delay: length * fps - (index === shots.length - 1 ? 0 : 22),
		duration: 22,
	});
	const tilt = index % 2 ? 3 : -3;
	return (
		<AbsoluteFill
			style={{
				background: color,
				color: ink,
				fontFamily: "Manrope Variable",
				fontWeight: 800,
				overflow: "hidden",
			}}
		>
			<div
				style={{
					position: "absolute",
					top: 111,
					left: 82,
					right: 82,
					display: "flex",
					justifyContent: "space-between",
					fontSize: 35,
					letterSpacing: -1,
				}}
			>
				<span>Maatram / Admissions</span>
				<span>
					{String(index + 1).padStart(2, "0")}　/　{shots.length}
				</span>
			</div>
			<div
				style={{
					position: "absolute",
					top: 184,
					left: 82,
					right: 82,
					height: 5,
					background: ink,
				}}
			/>
			<div
				style={{
					position: "absolute",
					top: 250,
					left: 82,
					fontSize: 34,
					letterSpacing: 2,
					textTransform: "uppercase",
				}}
			>
				{label}
			</div>
			<div
				style={{
					position: "absolute",
					top: 334,
					left: 75,
					fontSize: 106,
					letterSpacing: -6,
					lineHeight: 1.04,
					whiteSpace: "pre",
					transform: `translateY(${-exit * 80 + (1 - enter) * 26}px)`,
					opacity: 1 - exit,
				}}
			>
				{title}
			</div>
			<div
				style={{
					position: "absolute",
					left: 142,
					top: 801,
					width: 796,
					height: 520,
					background: paper,
					borderRadius: 34,
					border: "6px solid",
					boxShadow: `12px 16px 0 ${ink}`,
					transform: `translate(${(index ? 1 - enter : 0) * 1100 - exit * 1200}px,${(1 - enter) * 55}px) rotate(${tilt * (1 + 2 * (1 - enter)) - exit * 14}deg)`,
				}}
			>
				<div
					style={{
						position: "absolute",
						inset: "-54px 0 auto 28px",
						width: 324,
						height: 49,
						borderRadius: "28px 28px 0 0",
						background: ink,
					}}
				/>
				<div
					style={{
						padding: "45px 48px 25px",
						fontSize: 36,
						letterSpacing: -1.5,
					}}
				>
					{heading}
				</div>
				<div
					style={{ margin: "0 48px", borderTop: "4px solid", paddingTop: 18 }}
				>
					{rows.map((row, i) => (
						<div key={row} style={{ height: rows.length === 4 ? 82 : 108 }}>
							<KineticText
								delay={20 + i * 14}
								style={{
									display: "flex",
									alignItems: "center",
									gap: 25,
									fontSize: 44,
									letterSpacing: -1.6,
								}}
							>
								<span
									style={{
										display: "grid",
										placeItems: "center",
										width: 59,
										height: 59,
										border: "4px solid",
										borderRadius: 15,
										background: icon === "miss" && i === 1 ? paper : color,
										fontSize: 32,
									}}
								>
									{icon === "miss" ? (i ? "?" : "✓") : i + 1}
								</span>
								{row}
							</KineticText>
						</div>
					))}
				</div>
				<div
					style={{
						position: "absolute",
						right: -70,
						top: -90,
						width: 196,
						height: 196,
						borderRadius: "100%",
						background: color === lemon ? mint : lemon,
						border: "6px solid",
						boxShadow: `6px 8px ${ink}`,
						transform: `scale(${stamp}) rotate(${(1 - stamp) * -55 + 9}deg)`,
					}}
				>
					<svg viewBox="0 0 100 100" aria-hidden="true">
						<path
							d={icons[icon]}
							stroke={ink}
							strokeWidth="9"
							strokeLinecap="round"
							strokeLinejoin="round"
							fill="none"
							pathLength="1"
							strokeDasharray="1"
							strokeDashoffset={1 - draw}
						/>
					</svg>
				</div>
			</div>
			<div
				style={{
					position: "absolute",
					top: 1440,
					left: 82,
					right: 82,
					fontSize: 51,
					fontWeight: 700,
					lineHeight: 1.23,
					letterSpacing: -1.7,
					opacity: 1 - exit,
				}}
			>
				<KineticText delay={62}>{copy}</KineticText>
			</div>
			<div
				style={{
					position: "absolute",
					bottom: 105,
					left: 82,
					right: 82,
					height: 12,
					background: "#14204028",
					borderRadius: 8,
				}}
			>
				<div
					style={{
						background: ink,
						height: "100%",
						borderRadius: 8,
						width: `${(100 * (index + frame / (fps * length))) / shots.length}%`,
					}}
				/>
			</div>
		</AbsoluteFill>
	);
}
export function Maatram() {
	const { fps } = useVideoConfig();
	let from = 0;
	return (
		<>
			{shots.map((shot, index) => {
				const start = from;
				from += shot[0] * fps;
				return (
					<Sequence
						key={shot[3]}
						name={shot[3].replaceAll("\n", " ")}
						from={start}
						durationInFrames={shot[0] * fps}
					>
						<Page shot={shot} index={index} />
					</Sequence>
				);
			})}
		</>
	);
}
