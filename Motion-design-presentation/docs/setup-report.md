# Orbit studio setup report

Use the [phase checklist](../PRODUCTION_STATUS.md), [command guide](../README.md), [skills inventory](../SKILLS_MANIFEST.md), [workflow catalog](workflows.md) and [role register](../AGENTS_MANIFEST.md) together.

## Environment and installation

- [x] Windows, Node 22.16.0, npm 10.9.2, Git 2.46.2, FFmpeg and FFprobe 9.1, four logical processors, 8 GB memory. Kept the existing parent repository and user Codex settings. The CLI on PATH reports 0.65.0.
- [x] npm dry run resolved peers before installation. Recovered a registry connection reset using cached downloads. Verified direct packages with npm ls. Exact versions and transitive lock are in package.json and package-lock.json.
- [x] All requested packages and skills installed. The skills CLI ran despite a newer recommended Node patch. See the external inventory for revision and license notes.
- [x] Remotion's browser provisioning attempt failed. This Windows system already has a Playwright Chromium headless shell. scripts/browser.cjs selects it automatically. Set STUDIO_BROWSER to an executable path for an override. Other systems can use the standard Remotion download.

| Direct packages | Version |
| --- | --- |
| remotion and @remotion/{bundler,cli,google-fonts,media,paths,renderer,shapes,three,transitions} | 4.0.551 |
| react and react-dom | 19.3.1 |
| typescript | 7.1.2 |
| three | 0.188.0 |
| @react-three/fiber and drei | 9.8.2 and 10.7.9 |
| gsap, zod and playwright | 3.15.1, 4.6.7 and 1.66.1 |
| @types/{node,react,react-dom,three} | 26.6.12, 19.3.4, 19.3.0 and 0.188.0 |
| @biomejs/biome, @fontsource-variable/manrope and yaml | 2.6.11, 5.3.2 and 2.9.1 |

## Codex and production

- [x] Eight external and twenty original project skills checked by name and YAML. A refreshed worker saw all 28. The original producer catalog predated installation. Open a new conversation in the project for current skills and roles. Restart Codex only if discovery stays stale. See the [official skills guide](https://developers.openai.com/codex/skills/).
- [x] Twelve project TOML files parsed and checked against the [custom agent guide](https://developers.openai.com/codex/subagents/). Each has a matching fallback card. No named registration was confirmed in this runtime. Three native workers plus the producer used four slots, with roles assigned by task and reused for review. No model override.
- [x] Workers handled concept, copy, skills, role setup and validator development. Producer handled the other visual, sound, engineering and integration tasks. Independent review covered [visuals](../reviews/visual.md), [motion](../reviews/motion.md) and [QA](../reviews/qa.md). Static frames came from the integrated composition. No separate pre-animation style-frame approval. No 3D scene was needed.
- [x] Applied the motion-studio sequence, cinematic-motion and UI timing guidance, Remotion frame-driven markup and the persistent shape and beat approach from the external skills. The demo uses original graphics and synthesized audio. It does not require online fonts, licensed stock or paid API keys.
- [x] Initial 540 × 960 draft, 900 frames, 60 fps. All 23 cues within 0.35 frame. FFprobe identified full-range yuvj420p. The validator now accepts both common 8-bit 4:2:0 ranges. Opaque sorting cards and delayed confirmation address the two motion notes.

## Final delivery checklist

- [x] TypeScript and Biome passed. All three Node tests passed. Studio served HTTP 200 and the composition inspector confirmed Orbit at 1080 × 1920, 60 fps and 900 frames.
- [x] Exported and checked six stills plus a full-size hero frame. Re-rendered the draft after motion fixes and inspected [the corrected sorting sequence](../previews/recheck.png).
- [x] Rendered [the master](../output/orbit.mp4) after [the draft](../output/draft.mp4). The master is 4,294,716 bytes. The final npm run qa passed including a complete FFmpeg decode of all 900 frames. The video is 15.000 seconds, 1080 × 1920, 60 fps, H.264 with 48 kHz AAC. Muted Edge playback reached the end at 15.019 seconds including the AAC tail.
- [x] All 23 decoded audio onsets measured within 0.35 frame. FFmpeg measured −23.0 LUFS integrated, 6 LU loudness range and −9.3 dBFS true peak. Listen at 0.8, 5.0, 9.2, 11.0 and 13.3 seconds for the hook, reveal, click, confirmation and CTA.
- [x] Inspected the decoded [master contact sheet](../previews/master.png) and [cut boundaries](../previews/cuts.png). The centered red point matches across the loop.

## Boundaries

The review used frame sampling and programmatic checks. Human listening and platform overlay testing remain open. Weekday labels sit near the right edge on phones with social controls. Check on the target platform before publishing. The CTA is illustrative. The remaining workflow variations, optional 3D pipeline and every individual library primitive have not been rendered independently. Review third-party license terms before redistributing the studio.
