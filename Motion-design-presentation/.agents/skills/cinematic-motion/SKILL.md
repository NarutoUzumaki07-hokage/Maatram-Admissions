---
name: cinematic-motion
description: "Choreograph frame-driven easing, stagger, camera movement and loops when implementing or correcting Remotion animation."
---

# Cinematic motion

Mark the focal event and intended hold before choosing interpolation curves.

## Workflow

1. Sketch poses for anticipation, travel, impact and recovery. Derive timing from useCurrentFrame and useVideoConfig. Convert local frame offsets once at the Sequence boundary.
2. Clamp interpolation outside travel. Use a custom easing curve for deliberate moves and a damped spring for elastic contact. Measure peak overshoot against crop and legibility margins.
3. Stagger related details along the reading direction and let secondary elements settle after the primary. Keep the camera tracking one anchor through the cut.
4. Use deterministic subframe sampling only when motion blur improves a fast pass. Compare a simpler pass without blur. For loops sample periodic phase f/N and compare the wrap step against adjacent velocities.

## Acceptance checklist

- [ ] Random seeks yield identical poses and resting frames stay stable.
- [ ] Motion supports the action and leaves a readable hold before exit.

## Example

`$cinematic-motion Tighten the window collapse.`

Pull windows apart slightly, accelerate toward one shared center, then stop the camera before revealing dashboard labels. Review the last travel frames at half speed.

## References

Read these paths from the project root.

- src/animations/ for timing presets
- storyboard/timeline.json for global cuts
- src/components/ for reusable motion primitives
