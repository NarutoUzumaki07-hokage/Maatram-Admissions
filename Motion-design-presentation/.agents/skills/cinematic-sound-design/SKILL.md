---
name: cinematic-sound-design
description: "Map music beats, synthesize or place sound effects and balance layers when a reel needs synchronized audio."
---

# Cinematic sound design

Read the global timeline and inventory source rights. Prefer original synthesis when no cleared recording is available.

## Workflow

1. Mark global frames for contact, changes of state and rests. Map each musical beat from the origin using round((offsetSeconds + beatIndex × 60 / BPM) × fps). Correct variable tempo sections using observed transients.
2. Design a hierarchy of ambience, rhythm and foreground action. Lead a transition with a riser or whoosh whose peak meets the cut. Use a short impact for arrival and leave space afterward.
3. Trim leading silence and apply short fades at nonzero sample boundaries. Convert frame offsets to samples using round(frame × sampleRate / fps). Avoid applying a Sequence offset twice.
4. Mix under dialogue, check summed peaks and mono playback, then compare decoded AAC transients with intended frames near the start and end. Distinguish intentional pre-roll from sync drift.

## Acceptance checklist

- [ ] Document sources, gains and intended sync frames. No clipping or truncated tails.
- [ ] A quiet passage separates major hits and the mix remains intelligible on small speakers.

## Example

`$cinematic-sound-design Score a 60 fps click at frame 510.`

At 48 kHz place the attack at sample 408000. Duck the motion bed briefly and measure the decoded attack near 8.5 seconds.

## References

Read these paths from the project root.

- storyboard/beat-map.json for cue positions
- public/sfx/ and public/music/ for source files
- src/audio/ for scheduling
