# Table Turn

A Lens for SPECS that keeps board-game night on the table. Whose turn it is, a turn timer and every player's score sit right at each seat of the table, and one big pinch strip by your hand runs the game. Built for the Devpost "Learn AR with SPECS" hackathon (Round 2, November to December 2026).

Demo video (1:55, Lens Studio preview): https://youtu.be/VMQMEIlqNTA

This is a single-wearer experience built and shown in the Lens Studio preview: a virtual table with four fixed seats stands in for a real one.

## What it does

- A stand-in card table at real size (90 cm square, top at 75 cm) with four seats: Me (near edge), then clockwise Ava, Ben and Cal.
- **Setup:** turn-length slider (30 s to 3 min, default 60 s) and Start game.
- **Active seat:** a warm glow strip along that edge of the table, plus an upright timer ring above the player's score tag. Other tags stay dim.
- **Control strip by your hand:** a two-row block on the table to your right, tilted toward you about 38 degrees below a level gaze: Undo, -1, +1, then Next turn and a "now: Ava 0:24" chip, so the key status is where your eyes already rest on your cards.
- **Scoring:** +1 / -1 apply to whoever's turn it is. Pinch another player's tag to select them for five seconds and score them out of turn.
- **Rounds:** a round counter at the table center ticks up when the turn comes back to Me. Undo steps back a seat, and lowers the round only when it crosses back over Me. Next turn and Undo also clear a pending score selection.
- **Timer:** at 10 s left the ring pulses amber and the chip turns amber; at zero both turn red with "time" and a two-note chime plays, configured to come from that seat's position (directional audio is not verified in the preview). The Lens never passes the turn by itself.
- Pinch only. No voice, no recognition of people, no recording.

## How it was made

1. **Planned with the Devpost Learn skill pack.** `plan-lens` interviewed the builder and wrote `devpost/design-brief.md` (approved).
2. **Built with CLAD.** Claude Code with Snap's `ls-clad` plugin (CLAD 1.1.0) built the Lens in Lens Studio 5.25 through the Lens Studio MCP: project init, asset plan, proxies, generated meshes and sound effects, UI, scripts, scene wiring, a static audit and an attempted runtime audit. Step records are in `.clad/steps/`.
3. **Tested with LEAF.** `tests/leaf/LeafTests/` holds one scenario per done criterion. All five pass in the Lens Studio preview.

| Done criterion | LEAF scenario | Result |
|---|---|---|
| Start game hides setup; Me glows; ring shows the chosen length | `dc1_start_game` | pass |
| Next turn moves clockwise; chip updates; Round 1 to 2 after Cal | `dc2_next_turn_and_round` | pass |
| +1 scores the active seat; a pinched tag takes +1 for five seconds | `dc3_score_and_seat_select` | pass |
| Undo steps back a seat, and the round when crossing Me | `dc4_undo` | pass |
| Amber at 10 s, red "time" plus chime at zero, waits for Next turn | `dc5_amber_red_chime` | pass |

Not covered by automated tests: whether the chime is audible and directional, dragging the slider (the timeout test sets 30 s through a test hook), pausing the ring, and -1. CLAD's automated runtime audit step was attempted but blocked by a package compile error during the build; the Lens was then verified by the LEAF runs above and by the recorded preview session. A supplementary LEAF reach test (`reach_ik_table_controls`), where a simulated arm reaches every control from the seated pose, also passes, including with LEAF's fail-fast diagnostic policy. Feel on real glasses (reading far tags, comfort over a long game) is unproven; this project was built and tested in the preview only.

## Open it

Open `table-turn-lens.esproj` in Lens Studio 5.25 or later, then use Preview 1 (Interactive Preview, Device: SPECS 27). Click to pinch.

Smoke test (about one minute): pinch **Start game** (Me glows, ring shows 1:00), pinch **Next turn** (glow and chip move to Ava), pinch **+1** (Ava's score goes to 1), pinch Ben's tag then **+1** (Ben scores out of turn), pinch **Undo** (back to Me), then let a turn run out (amber at 0:10, red "time" at 0:00).

### LEAF tests (optional)

The LEAF scenarios live in `tests/leaf/LeafTests/`, outside `Assets/`, because they need Snap's **Leaf** package, which is not redistributed here (Snap provides it through the Lens Studio Asset Library, without a license for redistribution). The Lens itself does not need Leaf and compiles without it. To run the tests: in Lens Studio open **Asset Library**, search for **Leaf**, install version 4.0.0 or later (it also installs its Bitmoji 3D dependency) and select **Trust and Load** when asked to load the LEAF plugin; move `tests/leaf/LeafTests` back to `Assets/LeafTests`; add a scene object with the `LeafIndex` component; then run the scenarios from the LEAF panel. Snap's guide "Test your Lens with LEAF" (docs.lensstudio.com, CLAD tools) covers the panel, and CLAD's `/specs-leaf-install-packages` skill does the install. The Lens Studio MCP's preview interaction tools install Snap's AI preview agent helper packages (MIT, specs-devs/packages) on first use; they are left out of this copy because they also depend on Leaf.

## AI and agent disclosure

This project was planned and built by AI coding agents, as the hackathon requires. Claude Code sessions running Claude Fable 5.2 ran the plan-lens interview and the CLAD build through the Lens Studio MCP. A coordinating Claude Code agent (Claude Opus 5.5), acting as Andrew Winton's agent, answered the plan-lens interview on his behalf, ran the post-review CLAD design pass, recorded and edited the demo video, and prepared the submission. Table Turn's scripts, meshes and sound effects in `Assets/` were generated in this project during the submission period; template assets and Snap packages are listed below.

## Pre-existing material

- Lens Studio SPECS Base Template and Snap packages in `Packages/` (InteractionKit, UIKit, Motion, Icons), plus the template's `Assets/Render/Echopark.hdr` environment map, used under Lens Studio's terms. Leaf, Bitmoji 3D and the AI preview agent packages are used for testing only and are installed on demand (see above), not included here.
- `Assets/Scripts/UIKitHelpers.ts` is a helper copied unchanged from Snap's CLAD plugin (`ls-clad`).
- Devpost Learn skill pack (`agent/skills/plan-lens`, MIT, challengepost/learn-specs).
- Full license texts and notices: `THIRD_PARTY_NOTICES.md`.
- Lens Studio's generated `AGENTS.md`, `CLAUDE.md` and `.gitattributes`.
- `tempAssetGen/gen_sfx_table_turn.js` is kept as a build record of how CLAD's `build-sfx` tool made the three sounds; its engine and project paths are placeholders, so it is not runnable as is.

The seat tags use custom InteractionKit interactables (rather than stock UIKit buttons) because a tag is both a status display and a pinch target for scoring another player out of turn, and its plate has to dim and glow with the turn.
