---
name: storyboard-director
description: "Plan frame-accurate shots, camera moves and transitions when creating or revising a storyboard and its JSON timeline."
---

# Storyboard director

Read the approved copy and composition metadata. Agree on integer frame boundaries with sound and motion owners.

## Workflow

1. Convert absolute cue times to frames by rounding seconds times fps. Compute durations by subtraction so accumulated rounding cannot drift. Keep intervals half-open internally and honor the repository schema on disk.
2. For each shot specify hero object, start and end pose, camera target, focal hierarchy, text hold, audio hit and exit anchor. Give each camera move a reason.
3. Write storyboard.json using the existing field names. Synchronize shot-list.md, timeline.json and beat-map.json. Count transition overlap once and map sequence-local frames back to composition time.
4. Check coverage from zero through duration minus one. Inspect each boundary on both sides and flag accidental black frames or jumps in screen direction.

## Acceptance checklist

- [ ] Shot starts, ends and cue frames agree across files.
- [ ] Every transition names the outgoing and incoming visual anchor.

## Example

`$storyboard-director Plan the first five seconds at 60 fps.`

Use [0,150) for the hook and [150,300) for window buildup. Inspect frames 149 and 150 for a stable punctuation mark.

## References

Read these paths from the project root.

- storyboard/storyboard.json and storyboard/timeline.json for the project format
- storyboard/beat-map.json for global audio cues
- src/Root.tsx for delivery settings
