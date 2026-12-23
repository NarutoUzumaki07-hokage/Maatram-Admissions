# Orbit technical review

Reviewed output/draft.mp4, SHA-256 `71EEBDB9B897C4D8D0B300CAF8694472FAB9F1CFF03B376F1DF6A81F3CB044BC`.

- [x] TypeScript passed. Biome checked 13 files. All three automated tests passed. The storyboard covers frames 0–899 and the declared WAV is present.
- [x] FFprobe identified 540×960 full-range H.264 at 60 fps with 900 frames and 48 kHz stereo AAC. Both tracks begin at zero. The 19 ms AAC tail falls inside the two-frame tolerance.
- [x] FFmpeg decoded the full draft. All 23 audio onsets fell within 0.35 frame of the beat map. The dashboard starts at f300. Local frame 252 places the press and ripple at f552 (9.200 s), matching the click. Row movement starts at f574 (9.567 s), then staggers every 12 frames with the cues.

**Resolved major validation issue, file-wide, f0–899 (0–15 s).** The original pixel format assertion rejected full-range yuvj420p. Accept both 8-bit 4:2:0 variants. The producer's updated validator passed on retest with `node scripts/validate.mjs output/draft.mp4`.

No open technical blocker on this draft. Full decoding and source inspection do not establish subjective playback quality. This review excludes any later revision and the final master.
