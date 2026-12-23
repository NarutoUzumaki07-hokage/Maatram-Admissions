---
name: product-ui-animation
description: "Animate product screenshots, dashboard metrics, cursors and interaction states for product demonstrations."
---

# Product ui animation

Use verified screen states and sanitized sample data. Identify what the viewer should see change.

## Workflow

1. Measure the control rectangle in source pixels. Apply the same crop, scale and perspective as its parent to the cursor hotspot and ripple. Anchor the hotspot at the pointer tip.
2. Schedule approach, deceleration, press, response and reading hold separately. Keep the cursor clear of labels and place the sound at the visible contact frame.
3. Animate sorting with stable item IDs. Compute each row’s initial and final positions, then interpolate a transform from their difference. Keep the text attached to its row.
4. For counters, interpolate numeric values before formatting with an explicit locale. Preserve units, final precision and column widths. Verify the result against the source screen.

## Acceptance checklist

- [ ] The click lands on the visible control even while the camera moves.
- [ ] The before and after states are legible and no sample metric becomes a claim.

## Example

`$product-ui-animation Animate sorting three tasks.`

Keep each task’s identity through the move. Offset starts by a few frames while the clicked button holds its pressed state, then rest on the ordered list.

## References

Read these paths from the project root.

- briefs/product.md for actual behavior
- public/screenshots/ for source captures
- storyboard/beat-map.json for click timing
