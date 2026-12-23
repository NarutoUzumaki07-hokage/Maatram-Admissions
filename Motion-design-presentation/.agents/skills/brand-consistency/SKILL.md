---
name: brand-consistency
description: "Audit logo usage, color accuracy, typography, product states and asset provenance against an existing brand system."
---

# Brand consistency

Use the latest approved brief. Distinguish user-provided brand material from proposed creative choices.

## Workflow

1. Inventory each asset by path, purpose, version, owner and usage permission. Flag unlicensed exports and sensitive screenshot data before rendering.
2. Match logo aspect, variant, background and exclusion area to its supplied rules. Record missing rules as assumptions. Confirm the correct family, weight and glyph coverage on the render host.
3. Map authored fills, type styles and spacing to role tokens. Sample flat interiors in rendered stills, then compare the encoded result separately to account for conversion and chroma subsampling.
4. Compare displayed features, labels and states to source captures. Return deviations with evidence, responsible token or asset, smallest fix and affected shots.

## Acceptance checklist

- [ ] Every intentional exception is documented and visible assets are traceable.
- [ ] No unsupported product behavior, stretched marks or silent font substitutions remain.

## Example

`$brand-consistency Audit Orbit’s action color.`

Compare the primary control and active cursor state to the same accent token. Check a flat interior pixel before attributing an antialiased edge to palette drift.

## References

Read these paths from the project root.

- briefs/brand.md and briefs/product.md for identity and product accuracy
- public/logos/ and public/fonts/ for master files
- src/design-system/ for implementation
