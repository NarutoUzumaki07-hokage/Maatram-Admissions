---
name: cinematic-3d
description: "Build deterministic Three.js and React Three Fiber product shots when real perspective, reflections, camera tracking or depth of field are needed."
---

# Cinematic 3d

Confirm that the shot benefits from geometry. Use a planar mockup for a flat screen with no visible edges.

## Workflow

1. Record model units, pivot, forward axis and screen aspect. Use a Remotion ThreeCanvas sized to the composition and derive transforms from the frame. Load models and textures before capture.
2. Match the camera field of view to the desired framing. Animate position and target separately, preserving perspective and a consistent horizon. Give heavier objects longer acceleration and settling.
3. Use broad key and rim lights to describe edges. Tune roughness and environment reflections without masking the screen. Check color space on UI textures against the original.
4. Focus on the interaction plane. Compare depth of field and shadow passes to a low-cost version at equal frames. Check silhouettes, clipping, specular flicker and readable labels at both extremes.

## Acceptance checklist

- [ ] The projected screen fits the bezel through the entire move.
- [ ] A repeated frame renders with matching pose, illumination and focus.

## Example

`$cinematic-3d Reveal an angled monitor.`

Rotate around its physical stand, ease toward a front view and stop before the cursor arrives. Keep a single highlight moving off the screen.

## References

Read these paths from the project root.

- src/three/ and src/cameras/ for shared scene code
- public/models/ and public/textures/ for approved inputs
