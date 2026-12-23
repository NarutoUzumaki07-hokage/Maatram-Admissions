# Orbit studio agents

The project supplies twelve standalone definitions under `.codex/agents/`. Each file sets name, description, developer instructions and reasoning effort. The session supplies the model and permissions. See the [OpenAI custom agent schema](https://developers.openai.com/codex/subagents/#custom-agents).

| Definition | Responsibility | Fallback section |
| --- | --- | --- |
| [creative_director](.codex/agents/creative_director.toml) | Develop the concept and give final creative approval | [Card](agents/roles/README.md#creative_director) |
| [copywriter](.codex/agents/copywriter.toml) | Write product hooks, scripts and calls to action | [Card](agents/roles/README.md#copywriter) |
| [storyboard_artist](.codex/agents/storyboard_artist.toml) | Plan keyframes, camera positions, transitions and timing | [Card](agents/roles/README.md#storyboard_artist) |
| [visual_designer](.codex/agents/visual_designer.toml) | Set visual direction and design reusable layouts | [Card](agents/roles/README.md#visual_designer) |
| [motion_engineer](.codex/agents/motion_engineer.toml) | Implement deterministic Remotion choreography | [Card](agents/roles/README.md#motion_engineer) |
| [ui_animator](.codex/agents/ui_animator.toml) | Animate the product demonstration and cursor | [Card](agents/roles/README.md#ui_animator) |
| [3d_artist](.codex/agents/3d_artist.toml) | Create physically plausible Three.js product shots | [Card](agents/roles/README.md#3d_artist) |
| [sound_designer](.codex/agents/sound_designer.toml) | Map beats, synthesize effects and mix audio | [Card](agents/roles/README.md#sound_designer) |
| [visual_critic](.codex/agents/visual_critic.toml) | Independently evaluate static visual quality | [Card](agents/roles/README.md#visual_critic) |
| [motion_critic](.codex/agents/motion_critic.toml) | Independently assess pacing, movement and continuity | [Card](agents/roles/README.md#motion_critic) |
| [qa_engineer](.codex/agents/qa_engineer.toml) | Independently test source, assets and encoded media | [Card](agents/roles/README.md#qa_engineer) |
| [render_engineer](.codex/agents/render_engineer.toml) | Render, optimize and verify delivery | [Card](agents/roles/README.md#render_engineer) |

## Discovery and verification

- The setup session provided four total concurrent slots, including the producer. It launched generic workers for external skills, custom skills and roles. These workers predate the new definitions.
- No named custom agent registration was confirmed in this session. Its delegation interface accepts tasks without a role selector. The separate CLI on PATH reported 0.65.0. Do not infer IDE capabilities from the CLI version.
- Open a fresh session in the trusted project with a current Codex client. Ask it to delegate a read-only review to `visual_critic` and inspect the resulting thread and role. If unavailable, delegate using the linked Markdown card and TOML instructions. If no delegation exists, disclose single-agent work.
- Markdown cards are fallback instructions only. File boundaries are conventions enforced during review. No global model, permission or concurrency overrides are needed. See [OpenAI delegation guidance](https://developers.openai.com/codex/subagents/).

## Handoff checklist

- [ ] Confirm the current slot limit and named-role availability.
- [ ] Identify one output per assignment and reserve non-overlapping paths.
- [ ] Wait for upstream decisions, then supply approved inputs and acceptance checks.
- [ ] Log the actual worker, evidence and unresolved issues in PRODUCTION_STATUS.md.
- [ ] Return integration to the producer before the next review.
