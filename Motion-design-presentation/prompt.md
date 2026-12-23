You are a senior AI systems architect, creative director,
and motion graphics engineer.

Your task is to transform this empty project folder into
a professional, reusable, multi-agent motion graphics
production studio powered by Codex and Remotion.

Execute the setup completely. Do not just explain the steps.

Use native Codex sub-agents wherever available. You have
explicit authorization to delegate independent tasks and
run multiple sub-agents in parallel during this setup.

==================================================
PHASE 1 — ENVIRONMENT AND PROJECT SETUP
==================================================

Inspect the current environment and project directory.

Check for:
- Node.js
- npm
- Git
- FFmpeg
- FFprobe
- Available Codex multi-agent capabilities
- Existing Codex configuration

Install missing project dependencies where supported.

Initialize a blank Remotion TypeScript project in the
current folder. Avoid unnecessary nested project folders.

Use the latest stable, mutually compatible versions of:

- Remotion
- React
- TypeScript
- @remotion/cli
- @remotion/renderer
- @remotion/transitions
- @remotion/paths
- @remotion/shapes
- @remotion/google-fonts
- @remotion/media
- @remotion/three
- Three.js
- React Three Fiber
- Drei
- GSAP
- Zod
- Playwright

Verify package availability and compatibility before
installation. Keep Remotion package versions aligned.

Configure the default composition:

Resolution: 1080x1920
Aspect ratio: 9:16
Frame rate: 60fps
Default duration: 15 seconds
Video codec: H.264
Audio codec: AAC
Output format: MP4

==================================================
PHASE 2 — INSTALL EXISTING CODEX SKILLS
==================================================

Inspect the following public repositories and verify
their available skills, installation instructions,
licenses and compatibility before installing.

Install the following skills at project level using
the skills CLI.

1. Remotion Best Practices

npx skills add remotion-dev/skills -a codex -y

2. Motion Graphics

npx skills add Barty-Bart/motion-graphics -a codex -y

3. Remocn

npx skills add Remocn/remocn --skill remocn -a codex -y

4. LottieFiles Motion Design

npx skills add LottieFiles/motion-design-skill -a codex -y

5. Frontend Design

npx skills add anthropics/skills --skill frontend-design -a codex -y

6. Web Design Guidelines

npx skills add vercel-labs/agent-skills --skill web-design-guidelines -a codex -y

Use the current supported CLI syntax if it differs.

Verify that each installed skill contains a valid
SKILL.md file and is discoverable by Codex.

Specifically check for capabilities covering:

- remotion-best-practices
- explainer-high-energy
- explainer-default
- sound-effects
- remocn
- motion-design
- frontend-design
- web-design-guidelines

Do not fabricate successful installations.

If a skill is unavailable, document the failure and
create an original local replacement where practical.

Do not install unrelated skills or execute untrusted
repository scripts blindly.

==================================================
PHASE 3 — CREATE CUSTOM SPECIALIZED SKILLS
==================================================

Create the following reusable project-level skills
inside .agents/skills/.

Each skill must contain a complete SKILL.md with
valid YAML frontmatter, a meaningful description,
activation conditions, workflow instructions,
quality criteria, examples and references.

Create supporting scripts, templates and references
where useful.

01. motion-studio

Master orchestration skill responsible for:
- Understanding user requirements
- Activating specialized agents
- Selecting applicable skills
- Managing task dependencies
- Coordinating production stages
- Integrating and validating deliverables

02. creative-director

Responsible for:
- Creative concepts
- Brand positioning
- Emotional storytelling
- Visual references
- Campaign consistency
- Avoiding generic AI-generated aesthetics

03. product-storytelling

Responsible for:
- Audience identification
- Hook generation
- Problem-solution narratives
- Feature-to-benefit conversion
- Product launch scripts
- Conversion-focused CTAs
- Short-form advertising copy

04. storyboard-director

Responsible for:
- Scene breakdown
- Frame-accurate timing
- Shot planning
- Camera movement
- Transition planning
- Visual continuity
- Storyboard JSON generation

05. premium-art-direction

Responsible for:
- Typography
- Color systems
- Editorial layouts
- Visual hierarchy
- Composition
- Premium SaaS product aesthetics
- Design consistency
- Static keyframe design

06. cinematic-motion

Responsible for:
- Anticipation
- Follow-through
- Overshoot
- Secondary motion
- Staggered choreography
- Custom easing
- Motion continuity
- Camera choreography
- Motion blur
- Seamless loops

07. product-ui-animation

Responsible for:
- Product screenshot animation
- Interactive UI demonstrations
- Cursor choreography
- Metric counters
- Dashboard animation
- Screen transitions
- Product feature highlights

08. cinematic-3d

Responsible for:
- Three.js and React Three Fiber
- Product mockups
- Device frames
- Perspective
- Lighting
- Reflections
- Depth of field
- Camera tracking
- Physically plausible 3D movement

09. cinematic-sound-design

Responsible for:
- Beat mapping
- Sound effects
- Music synchronization
- Audio layering
- Impacts
- Risers
- Whooshes
- Transition sounds
- Silence and dynamic range
- Audio mixing

10. motion-quality-review

Responsible for:
- Identifying generic motion
- Typography inspection
- Readability
- Frame-by-frame review
- Visual consistency
- Transition quality
- Animation pacing
- Mobile safe zones
- Technical defects

11. render-engineer

Responsible for:
- Render performance
- Asset optimization
- Codec configuration
- FFmpeg and FFprobe
- Export validation
- Audio synchronization
- Final delivery

12. brand-consistency

Responsible for:
- Brand asset management
- Logo usage
- Font consistency
- Color accuracy
- Product accuracy
- Design token enforcement

These must be substantive, usable skills.
Do not create empty placeholders or superficial files.

==================================================
PHASE 4 — CONFIGURE NATIVE CODEX SUB-AGENTS
==================================================

Inspect the current official Codex documentation for
supported custom agent configuration and multi-agent
orchestration.

Use native Codex custom agent definitions where
supported, including project-local .codex/agents/
configuration when appropriate.

Do not invent unsupported configuration keys.

Create the following specialized agent roles.

AGENT 01 — creative_director
Owns creative strategy, vision, storytelling direction
and final creative approval.

AGENT 02 — copywriter
Owns hooks, marketing copy, scripts, product benefits
and calls to action.

AGENT 03 — storyboard_artist
Owns scene planning, shot lists, keyframes, timing
and transition specifications.

AGENT 04 — visual_designer
Owns visual design, typography, layout, color systems,
backgrounds and reusable design components.

AGENT 05 — motion_engineer
Owns Remotion animation, transitions, spring physics,
animation utilities and scene implementation.

AGENT 06 — ui_animator
Owns product demonstrations, animated interfaces,
cursor interactions and dashboard choreography.

AGENT 07 — 3d_artist
Owns Three.js scenes, 3D mockups, materials,
lighting and camera movement.

AGENT 08 — sound_designer
Owns music mapping, SFX, audio timing and mixing.

AGENT 09 — visual_critic
Independently reviews visual design quality and
identifies generic, inconsistent or weak compositions.

AGENT 10 — motion_critic
Independently reviews timing, animation quality,
camera movement and choreography.

AGENT 11 — qa_engineer
Owns compilation checks, automated testing, frame
inspection and technical output verification.

AGENT 12 — render_engineer
Owns rendering, encoding, optimization and delivery.

For each agent define:

- Role
- Responsibilities
- Relevant skills
- Required inputs
- Expected outputs
- File ownership
- Dependencies
- Quality acceptance criteria
- Handoff instructions
- Restrictions
- Appropriate reasoning effort where supported

Use only models available to the current Codex account.

Respect the runtime's actual concurrency limits.

Do not attempt to run all twelve agents simultaneously
unless the environment supports it and the work benefits.

Reuse agent slots across production stages.

If native custom agents are unavailable, create reusable
agent role definitions as Markdown files and use native
task delegation with those instructions.

Clearly distinguish actual registered agents from
Markdown-only fallback roles.

==================================================
PHASE 5 — BUILD THE ORCHESTRATION SYSTEM
==================================================

Create a comprehensive project-root AGENTS.md.

Configure the main Codex agent as the executive
producer, creative director and orchestrator.

Whenever I explicitly request multi-agent production
or invoke the motion-studio workflow, coordinate
specialized sub-agents as follows.

STAGE 1 — PRE-PRODUCTION

Run independent tasks in parallel:

- Creative director develops concepts.
- Copywriter develops script and hooks.
- Visual designer develops visual direction.

Consolidate the results into a shared creative brief.

STAGE 2 — STORYBOARD

- Storyboard artist creates shot-by-shot planning.
- Sound designer creates a preliminary beat map.
- Visual designer establishes design tokens.

Resolve dependencies before implementation.

STAGE 3 — VISUAL DEVELOPMENT

- Create representative static keyframes.
- Build the design system.
- Prepare product assets.
- Review composition and visual hierarchy.

STAGE 4 — PRODUCTION

Parallelize independent implementation:

- Motion engineer builds animation infrastructure.
- UI animator builds product demonstrations.
- 3D artist builds required product scenes.
- Sound designer prepares synchronized audio.

Use additional execution waves if concurrency is limited.

STAGE 5 — INTEGRATION

Main agent integrates:

- Scene compositions
- Shared components
- Animation timings
- Transitions
- Audio tracks
- Final timeline

STAGE 6 — INDEPENDENT REVIEW

Delegate independent reviews to:

- Visual critic
- Motion critic
- QA engineer

Require specific findings with timestamps, frame
numbers, severity and actionable recommendations.

STAGE 7 — REFINEMENT

Fix identified defects.
Re-render affected frames.
Repeat verification as necessary.
Avoid endless subjective revision loops.

STAGE 8 — FINAL DELIVERY

Render the final MP4.
Verify metadata and playback.
Generate preview images and delivery documentation.

ORCHESTRATION RULES

- Only delegate tasks with clear deliverables.
- Parallelize independent work.
- Respect dependencies.
- Assign separate file ownership.
- Prevent conflicting edits.
- Establish shared interfaces before implementation.
- Keep the orchestrator responsible for integration.
- Require concise completion reports from agents.
- Maintain a shared production status document.
- Never claim agents ran when they did not.
- Never simulate completed reviews.
- Ask for user input only when genuinely necessary.

==================================================
PHASE 6 — CREATE PROJECT STRUCTURE
==================================================

Create an organized structure similar to:

.agents/
  skills/

.codex/
  agents/

agents/
  roles/

briefs/
  product.md
  audience.md
  brand.md
  creative-brief.md

storyboard/
  storyboard.json
  shot-list.md
  timeline.json
  beat-map.json

src/
  Root.tsx
  index.ts
  compositions/
  scenes/
  components/
  animations/
  transitions/
  cameras/
  three/
  audio/
  typography/
  design-system/
  hooks/
  utils/
  schemas/

public/
  assets/
  logos/
  screenshots/
  fonts/
  music/
  sfx/
  textures/
  models/

scripts/
reviews/
previews/
output/
docs/

AGENTS.md
README.md
PRODUCTION_STATUS.md
SKILLS_MANIFEST.md
AGENTS_MANIFEST.md
.env.example
.gitignore

Adapt this structure to actual Codex and Remotion
requirements.

==================================================
PHASE 7 — CREATE REUSABLE MOTION COMPONENTS
==================================================

Build a reusable, typed motion component library.

Include:

- KineticText
- WordReveal
- CharacterReveal
- MaskReveal
- CounterAnimation
- AnimatedGradient
- CursorAnimation
- ClickRipple
- ProductShowcase
- DeviceMockup
- FloatingCard
- PerspectiveCard
- CameraZoom
- CameraPan
- ParallaxLayers
- LogoReveal
- CTAButton
- StaggerGroup
- AnimatedChart
- SVGPathDraw
- LightSweep
- SceneTransition
- AudioCue

Use deterministic, frame-driven animations.

Use useCurrentFrame(), useVideoConfig(), spring()
and interpolate() appropriately.

Avoid uncontrolled CSS animation, setTimeout,
requestAnimationFrame and Math.random() for
rendered animation.

Create shared animation presets for:

- Premium minimal
- High energy
- Cinematic
- Playful
- Editorial
- Technical SaaS

Include reduced-complexity options for slow rendering
environments.

==================================================
PHASE 8 — ESTABLISH PREMIUM CREATIVE STANDARDS
==================================================

Use the following as creative principles:

- Apple-inspired cinematic product presentation
- Linear-inspired clean interface choreography
- Stripe-inspired visual storytelling
- Vercel-inspired typography and precision
- Nothing-inspired graphic identity
- Spotify Wrapped-inspired rhythmic energy

Use original designs and assets.

Avoid:

- Generic purple gradients
- Excessive glassmorphism
- Random floating objects
- Unmotivated camera movement
- Repetitive bounce animations
- Excessive glow
- Identical scene transitions
- Simultaneous entrances without purpose
- Default-looking templates
- Unreadably small text
- Invented product claims
- Unlicensed music or assets

Prioritize:

- Strong visual hierarchy
- Intentional negative space
- Beautiful static keyframes
- Frame-accurate choreography
- Controlled anticipation and overshoot
- Meaningful transitions
- Mobile-first readability
- Sound and motion synchronization
- Brand consistency
- Original visual identity

==================================================
PHASE 9 — AUTOMATION AND COMMANDS
==================================================

Create working npm scripts for:

npm run dev
npm run studio
npm run typecheck
npm run lint
npm run test
npm run preview
npm run frames
npm run render
npm run render:draft
npm run render:final
npm run validate
npm run qa

Implement supporting scripts for:

- Storyboard validation
- Asset validation
- Representative frame extraction
- Contact sheet generation
- Missing asset detection
- Composition metadata inspection
- Audio stream verification
- Final video verification

Use FFprobe where available.

Ensure the scripts work on the current platform.

==================================================
PHASE 10 — BUILD A WORKING DEMONSTRATION
==================================================

Create a complete 15-second demonstration reel for
an original fictional productivity product named
"Orbit".

Use this demonstration to validate the studio.

Format: 1080x1920
FPS: 60
Duration: 15 seconds
Total frames: 900

Scene 1 — 0.0 to 2.5 seconds
Bold kinetic typography.
"Too many tabs?"
Strong opening composition.
Rhythmic word-by-word animation.

Scene 2 — 2.5 to 5.0 seconds
Overlapping productivity windows.
Increasing visual complexity.
Everything collapses into a single point.

Scene 3 — 5.0 to 8.0 seconds
Cinematic product reveal.
An original Orbit dashboard appears.
Controlled perspective and lighting.

Scene 4 — 8.0 to 12.0 seconds
Animated product walkthrough.
Cursor interactions.
Tasks automatically organize into a clean dashboard.

Scene 5 — 12.0 to 15.0 seconds
Original Orbit logo reveal.
"Everything in its place."
Animated CTA.
Seamless ending.

Include original or appropriately licensed sound effects.

Use this demo to exercise the installed skills,
custom agents and orchestration workflow.

Render representative frames and inspect them.
Render a draft before attempting the final export.

Produce a final MP4 if the environment supports it.

==================================================
PHASE 11 — CREATE REUSABLE WORKFLOW SKILLS
==================================================

Add reusable skill entry points for:

$motion-studio
$create-reel
$create-storyboard
$create-product-demo
$create-logo-animation
$review-motion
$render-video
$improve-animation
$create-brand-system

Use actual supported Codex skill invocation conventions.

Document how to invoke each workflow.

Make $motion-studio the primary entry point that
coordinates relevant specialized agents and skills.

Do not claim unsupported slash commands are registered.

==================================================
PHASE 12 — VERIFY EVERYTHING
==================================================

Before completing the task:

1. Verify installed dependencies.
2. Verify installed external skills.
3. Verify custom skill frontmatter.
4. Validate agent configurations.
5. Test actual sub-agent delegation when available.
6. Run TypeScript checks.
7. Run linting.
8. Run automated tests.
9. Validate the Remotion composition.
10. Render representative frames.
11. Inspect the visual results.
12. Verify the demonstration video.
13. Check audio synchronization.
14. Document remaining limitations.

Create a final setup report containing:

- Installed dependencies and versions
- Successfully installed skills
- Custom skills created
- Registered agents
- Fallback agent roles
- Available concurrency
- Completed orchestration tests
- Available commands
- Render verification results
- Failed installations
- Remaining blockers
- Instructions for future projects

Tell me whether I need to restart Codex or open a
new session to discover newly installed skills.

==================================================
GENERAL EXECUTION INSTRUCTIONS
==================================================

Work autonomously and persist through recoverable errors.

Use real files, real installations, real tests and real
agent delegation wherever supported.

Do not stop after writing a plan.
 
Do not leave empty placeholder implementations.

Do not modify global Codex settings unless required
and authorized.

Keep the setup project-local wherever possible.

Do not require paid APIs for the default workflow.

Do not expose secrets or install unnecessary services.

Use the latest official documentation to verify any
configuration syntax that may have changed.

At completion, provide a concise summary and explain
how I can start producing my own product reels.

Begin the complete setup now.