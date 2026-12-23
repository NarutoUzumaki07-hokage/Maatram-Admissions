---
name: improve-animation
description: "Refine an existing animation when a user reports weak pacing, awkward motion, unclear emphasis or a discontinuity."
---

# Improve animation

Identify the affected frame range, current intent and a visible success condition. Keep an unchanged comparison render.

## Workflow

1. Use motion-quality-review to distinguish a timing issue from a weak static pose. Inspect adjacent frames and plot the dominant object’s positions if velocity appears uneven.
2. Locate the controlling sequence and all callers of any shared preset. Change the smallest relevant variable, such as hold length, travel distance or relative start. Preserve downstream cue frames unless deliberately retiming.
3. Render the same range including both neighboring cuts. Compare at speed and by stepping. Check audio alignment, other callers and the accepted end pose. Stop when the stated defect is resolved.

## Acceptance checklist

- [ ] Show before and after evidence for the reported problem.
- [ ] The correction preserves unrelated shots and introduces no new clipping or cue drift.

## Example

`$improve-animation Make the dashboard easier to read.`

If the resting layout is clear, settle the camera earlier and reuse the gained frames as a hold. Compare the interval where labels are stable.

## References

Read these paths from the project root.

- .agents/skills/cinematic-motion/SKILL.md for easing choices
- storyboard/beat-map.json for protected cue frames
