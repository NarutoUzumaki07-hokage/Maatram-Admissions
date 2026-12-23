---
name: create-storyboard
description: "Turn a brief or script into shot lists, storyboard JSON, timeline settings and synchronized beat maps before animation."
---

# Create storyboard

Collect the approved text, delivery settings and available visuals. Keep this pass focused on planning.

## Workflow

1. Use storyboard-director to divide the script by changes in what the viewer knows. Sketch the starting pose, end pose and visual link for each shot.
2. Mirror the existing storyboard array with name, start, end and action fields. Keep camera, copy and asset notes in shot-list.md. Keep composition metadata and asset paths in timeline.json.
3. Coordinate cue frames with cinematic-sound-design. Retain the beat-map format consumed by the source. Validate contiguous ranges, asset references and global cue bounds before handoff.

## Acceptance checklist

- [ ] The first start is zero, each end equals the next start and the final end equals durationInFrames.
- [ ] Report missing source assets separately from timing defects.

## Example

`$create-storyboard Plan a three-second title at 60 fps.`

A single valid shot could be {"name":"Title","start":0,"end":180,"action":"Reveal the headline and hold"}. Put line breaks and the end pose in the shot list.

## References

Read these paths from the project root.

- storyboard/ for existing file formats
- .agents/skills/storyboard-director/SKILL.md for timing conventions
