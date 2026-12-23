---
name: render-engineer
description: "Optimize and verify Remotion exports when producing deliverables or investigating rendering failures."
---

# Render engineer

Confirm composition ID, frame rate, duration, codecs, requested dimensions, destination and free space. Preserve accepted exports when testing changes.

## Workflow

1. Run the project checks and inspect composition metadata. Resolve missing assets and fonts before starting a long encode.
2. Time a representative heavy frame. Reduce oversized textures and repeated decoding before lowering concurrency for memory pressure. Treat reduced effects as draft-only unless approved.
3. Render the draft and inspect framing, motion and sync. Render the approved version at target size. Probe the actual streams with ffprobe -v error -count_frames -show_streams -show_format -of json followed by the quoted file path.
4. Compare decoded frame count, rational fps, dimensions, duration, pixel format and audio properties against the brief. Use FFmpeg with -v error -xerror -i INPUT -f null - for a decode pass. Check first and last action cues plus the loop.

## Acceptance checklist

- [ ] Attach actual probe outcomes and identify any unverified playback checks.
- [ ] The delivered path, preview stills and revision all describe the same cut.

## Example

`$render-engineer Verify the default vertical reel.`

Expect 900 decoded frames at 60 fps, 1080×1920, H.264 and AAC in MP4. Investigate drift using decoded cues before changing source offsets.

## References

Read these paths from the project root.

- package.json for project commands
- src/Root.tsx for registered compositions
- output/ for final artifacts
