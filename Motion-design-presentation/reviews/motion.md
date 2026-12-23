# Orbit motion review

Independent motion critic on output/draft.mp4 (SHA-256 71EEBDB9B897C4D8D0B300CAF8694472FAB9F1CFF03B376F1DF6A81F3CB044BC). FFprobe confirmed 540×960, 60 fps and 900 frames.

- [x] Inspected previews/cuts.png. The warm field and red dot match the loop endpoints. The dashboard stays positioned at frame 480 (8 s), so the user can follow the cursor without reacquiring the action.
- [x] Sampled frames 528–666 in steps of six with FFmpeg in previews/motion.png. The pointer has reached Organize by frame 552 (9.2 s), the planned click cue. The ripple follows, then sorting takes over as the pointer fades. At frame 642 (10.7 s) the numbered order is legible and stays steady through at least frame 666 (11.1 s).
- [ ] Real-time listening, playback and final export review were outside this sampled review. Beat comparisons use storyboard/beat-map.json.

## Findings

| Severity | Time and frame | Evidence | Correction and retest |
| --- | --- | --- | --- |
| Minor | 9.8–10.3 s, 588–618 | Incoming rows briefly show the old text underneath. Write brief and Review designs share space at 594. | Keep a solid moving card backing and fade only its secondary labels. Step through 576–624. |
| Minor | 10.4 s, 624 | The green Organized state appears while Book studio is moving and Share notes still lacks its number. | Switch confirmation at 642 when the list has settled. Verify 618–660. |

The settled state communicates the result. Neither issue blocks the draft.
