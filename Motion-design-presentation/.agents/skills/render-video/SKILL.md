---
name: render-video
description: "Render and verify a specified Remotion composition when the creative cut already exists."
---

# Render video

Read package scripts, output paths and actual composition IDs before selecting a command.

## Workflow

1. Match registered settings to the requested deliverable. Run typecheck, lint and tests. Resolve missing assets, unsupported codecs or stale composition IDs first.
2. Run npm run frames and inspect the representative stills. Use npm run render:draft for the configured project, or the equivalent Remotion command for a different ID. Stop at draft when requested.
3. After draft review, run npm run render:final for the configured target. Run npm run validate and follow render-engineer for stream, decode and sync checks against the actual file.

## Acceptance checklist

- [ ] The final path is current and the probe matches the requested cut.
- [ ] Delivery notes distinguish completed checks from any unsupported checks.

## Example

`$render-video Render Orbit as the delivery MP4.`

Check the role of each project script first. Confirm both audio and video streams in the resulting file and inspect the final hold.

## References

Read these paths from the project root.

- package.json and remotion.config.ts for command defaults
- .agents/skills/render-engineer/SKILL.md for verification
