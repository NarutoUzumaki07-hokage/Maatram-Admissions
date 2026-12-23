---
name: review-motion
description: "Review an existing composition or rendered clip and report prioritized frame-specific findings without changing production code."
---

# Review motion

Identify the target revision, reference brief, timebase and requested focus. Use source frame numbers when a draft is rescaled.

## Workflow

1. Use motion-quality-review for a real-time pass, a muted phone-size pass and a boundary inspection. Capture only evidence you actually observed.
2. Separate design findings from timing and export defects. Note which checks need a video when only stills are available.
3. Return findings in descending severity with exact frame, timestamp, visible consequence, correction and retest range. Include tested ranges even if no issues were found.

## Acceptance checklist

- [ ] No speculative issue is reported as observed.
- [ ] The report identifies the inspected artifact and leaves production files unchanged.

## Example

`$review-motion Review the Orbit reveal cut.`

Inspect both sides of frame 300 at 5.000 seconds, then play the surrounding second to check perceived continuity.

## References

Read these paths from the project root.

- .agents/skills/motion-quality-review/SKILL.md for severity criteria
- reviews/ for previous inspection records
