---
name: create-brand-system
description: "Create a motion-ready identity, reusable design tokens and proof frames from approved assets or an original brand direction."
---

# Create brand system

Separate explicit constraints from proposed defaults. Record source rights and required brand variants.

## Workflow

1. Choose a distinguishing visual rule from product behavior. Assign neutral, ink, accent and semantic colors and define display and functional type with fallbacks.
2. Define spacing, logo exclusion area, imagery, motion cadence and sound character. Put rationale and usage examples in briefs/brand.md and reusable values in src/design-system/.
3. Use premium-art-direction to prove the system on a dense screen and a sparse end card. Run brand-consistency on the rendered frames and adjust shared values before making exceptions.

## Acceptance checklist

- [ ] One semantic token has one meaning across scenes.
- [ ] Both proof frames remain legible on a phone and preserve approved artwork.

## Example

`$create-brand-system Create a restrained identity for Orbit.`

Use an orbiting point as the action cue. Show the accent once on the active control and once in the closing mark, then document the motion rule.

## References

Read these paths from the project root.

- briefs/creative-brief.md for positioning
- .agents/skills/premium-art-direction/SKILL.md for proof frames
- .agents/skills/brand-consistency/SKILL.md for checks
