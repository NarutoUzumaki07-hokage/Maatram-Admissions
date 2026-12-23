# Orbit motion studio

Open this directory as the Codex workspace. Read [the setup checklist](docs/setup-report.md), [workflow prompts](docs/workflows.md), [agent manifest](AGENTS_MANIFEST.md) and [skill inventory](SKILLS_MANIFEST.md). No hosted generation service or API key is required.

## Start a project
1. Save the Orbit demo or use a separate working copy before changing the active timeline. Replace the product, audience and brand briefs in `briefs/`. Include an approved CTA, evidence for claims and the desired delivery platform.
2. Put approved logos and screens under `public/`. Keep private data out of screenshots. List media relative to public in storyboard/timeline.json.
3. In Codex, type `$motion-studio Create a 15-second portrait launch reel from briefs/product.md. Use my approved screenshots. Render and verify a draft before the final MP4.` For a plan only, start with `$create-storyboard`. If the skills are missing from the picker, reopen the workspace in a new session and restart Codex if needed.
4. Run `npm run studio` and scrub the timeline. Check the opening, focus change, interaction and CTA at phone size. Keep cut frames in sync with storyboard/storyboard.json. Frame zero is the first frame. End frames are exclusive.
5. Run `npm run frames`, `npm run render:draft`, then `node scripts/validate.mjs output/draft.mp4`. Review the draft. Run `npm run render:final` followed by `npm run qa`. Archive deliverables before reusing the same output names.

## Local setup
Use a current Node 22 LTS patch or newer compatible Node, npm, Git, FFmpeg and FFprobe on PATH. On another machine run `npm ci`. The first render can download a headless browser. Keep public media local. No global Codex edits are required.

| Command after npm run | Result |
| --- | --- |
| dev or studio | Interactive Remotion timeline |
| typecheck / lint / test | TypeScript, Biome, Node checks |
| sound | Rebuild Orbit's original percussive score from the beat map |
| validate | Storyboard, media and live composition inventory |
| preview | Full size frame 450 |
| frames | Six PNGs and previews/contact.png |
| render:draft | output/draft.mp4 at 540 × 960 |
| render or render:final | output/orbit.mp4 at 1080 × 1920 |
| qa | Recheck source, inputs and decoded master including sound offsets |

Use `node scripts/cuts.mjs output/orbit.mp4` for a sheet of decoded frames around cuts and loop endpoints. The studio reuses a Playwright headless shell on Windows when available. Set `STUDIO_BROWSER` to an absolute browser executable path to override detection.

## Adapt the template
The active project is Orbit. Change registration in src/Root.tsx, the cuts in src/compositions/Orbit.tsx, scene content, storyboard files, the composition ID and filenames in package scripts, sample frames in scripts/frames.mjs and Orbit fixtures in scripts/studio.test.mjs together. Update the cue checker for continuous music. The current check measures isolated transients. The click is at global frame 552, dashboard frame 252. Reveal and walkthrough share one uninterrupted camera move.

Use the named exports in src/components/index.tsx. Delays and durations use local frames. Choose a spring from src/animations/presets.ts for KineticText. Use lightweight on ProductShowcase or AnimatedGradient to skip perspective or gradient work. Use Sequence for independent tracks and keep procedural layers frame driven. Avoid system-specific fonts in new work. The demo bundles Manrope locally.

See [Remotion licensing](https://www.remotion.dev/license) and SKILLS_MANIFEST.md before redistributing the studio.
