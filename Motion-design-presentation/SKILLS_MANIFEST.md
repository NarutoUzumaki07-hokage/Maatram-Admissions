# Studio skills

## Original project skills

The [workflow guide](docs/workflows.md) lists the nine entry points and eleven additional specialists. All 20 live under .agents/skills and passed the skill-creator metadata check. The project test also checks directory names and YAML descriptions for both original and external skills. The parent workspace has another motion-design skill. Use the project's copy explicitly if discovery is ambiguous.

## External installation checklist

- [x] Inspected the six repository snapshots, skill inventory, README instructions and license notices. Selected only the requested capabilities.
- [x] Installed with [skills CLI](https://github.com/vercel-labs/skills) 1.12.2 from local clones using `npx --yes skills@1.12.2 add <clone> --skill <names> -a codex -y`. No repository setup scripts ran.
- [x] Compared all eight SKILL.md files to source by hash. Verified all eight through `npx skills list -a codex`. The lock preserves CLI hashes with temporary source paths replaced by GitHub IDs. No replacements needed.

| Snapshot | Project skills | Usage and rights |
| --- | --- | --- |
| [Remotion](https://github.com/remotion-dev/skills/tree/2d814248b8204fd4ee081ec67a8d334f020a3b88) | remotion-best-practices | Version 4.0.551 router. Use bundled references. No standalone LICENSE found in this generated repository. Confirm redistribution terms before publishing. Review Remotion runtime terms separately. |
| [Motion Graphics](https://github.com/Barty-Bart/motion-graphics/tree/3d83d987d658601d8a1269eb691622bdcd427335) | explainer-high-energy, explainer-default, sound-effects | MIT. Adapt timing and shot principles to frame-driven Remotion. Bundled SFX are CC0 per sound-effects/LICENSES.md. Upstream credits Geist under OFL and Lucide under ISC. |
| [Remocn](https://github.com/Remocn/remocn/tree/7a7e03f67858f1959d5d404eada792ccca212bd1) | remocn | MIT. Review registry code and dependencies before adding any components. |
| [LottieFiles](https://github.com/LottieFiles/motion-design-skill/tree/d77a9fc8cb371cab1ba5420df5bfd232cd14c9bb) | motion-design | MIT. Use easing and choreography guidance locally. Optional MCP integration omitted. |
| [Anthropic](https://github.com/anthropics/skills/tree/c82f95bc9d46711013adb11f692bcd915f559ce0) | frontend-design | Apache 2.0 in skill LICENSE.txt. Apply design guidance to dashboard mockups. |
| [Vercel](https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97) | web-design-guidelines | README declares MIT. Fetching current UI guidelines requires network access. |

Start a fresh Codex session at this root if the new skills do not appear in the $ picker. Use Node 22.20+ for the CLI. Installation succeeded on 22.16 with an engine warning. To reproduce, check out the linked revisions and run the command above per row. Review changes before upgrading.

## Upstream MIT notices


### Barty-Bart-motion-graphics

MIT License

Copyright (c) 2026 Bart

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

The Geist and Geist Mono fonts in skills/motion-broll/engine/fonts are
licensed separately under the SIL Open Font License 1.1 (see OFL-Geist.txt).
Icon paths are adapted from Lucide (ISC License).

### Remocn-remocn

MIT License

Copyright (c) 2026 Remocn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### LottieFiles-motion-design-skill

MIT License

Copyright (c) 2025 LottieFiles

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
