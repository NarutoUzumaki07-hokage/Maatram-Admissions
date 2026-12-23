---
name: motion-quality-review
description: "Inspect a draft or frame sequence for visual defects, generic choreography, weak storytelling or mobile readability."
---

# Motion quality review

Record the exact revision, dimensions, fps and evidence available. Identify limitations of still-only review.

## Workflow

1. Watch once muted at phone size. State the hook, action and payoff from memory. Flag any point where the cursor or an overlay hides the only proof.
2. Compare settled frames for hierarchy, contrast, line breaks, safe zones and brand consistency. Check the longest string and smallest functional label against the intended platform overlays.
3. Step through each cut at offsets −2, −1, 0, +1 and +2. Check clipping, flashes, doubled UI, position jumps, frozen frames and repeated easing. Watch again at speed with audio.
4. For each issue report frame, seconds, severity, observed evidence, consequence, smallest correction and retest range. Mark broken output or false claims as blockers, lost comprehension as major and cosmetic issues as minor.

## Acceptance checklist

- [ ] Every finding is reproducible and tied to the inspected revision.
- [ ] Separate verified results, aesthetic preferences and checks that remain unavailable.

## Example

`$motion-quality-review Inspect a dashboard cut at frame 480.`

Example finding if observed — f480 / 8.000 s, major. The cursor covers the only task name. Move the resting hotspot down one row and replay f474–498.

## References

Read these paths from the project root.

- previews/ and output/ for review inputs
- briefs/brand.md and storyboard/shot-list.md for intent
- reviews/ for prior findings
