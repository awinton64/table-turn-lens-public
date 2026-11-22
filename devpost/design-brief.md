---
status: approved
---

# Design brief: Table Turn

## The one spatial moment
Four of us are around a square table, cards in hand, and I'm the one keeping the game moving. Without looking away from the table I see a soft glow on the table edge in front of whoever's turn it is, with their name and a small timer ring counting down at their seat, a score tag at every seat, and one big Next turn button near my own hand that slides the glow to the next seat clockwise.

## Why it belongs on glasses
- Uses: draws in the world (game-keeping sits on the table, at each player's seat) and leaves your body free (hands stay on the cards, eyes stay on the table).
- Why it's better than the phone or laptop version: whoever keeps the game moving usually juggles whose turn it is, a turn timer for slow players, and running scores on a phone or scrap paper while holding cards. Here the game-keeping lives on the table itself, so nobody looks down at a phone.

## Product or overlay
- Type: overlay. It responds to a real table and the seats around it.
- What the real version would sense: where the real table is. On real glasses the table would be placed by hand once. It never recognizes people.
- Stand-in for the preview: a virtual square card table at real size, about 90 cm square, top at about 75 cm high, roughly 70 cm in front of where the wearer starts (measured to the table center (default), so the wearer sits at the near edge). Four seats, one per edge. Names are fixed for the demo: Me (near edge, seat 1), then clockwise Ava, Ben, Cal. No name entry.

## Where things live
- Where the user is looking during the main task: eyes mostly rest low, on my cards and the near-edge control strip, with glances up at the active seat. Everything is for the wearer, so all text faces the wearer.
- Wearer viewpoint: seated at the near edge, eyes about 120 cm above the floor (default).
- Score tags (one per seat): standing up at that seat's edge of the table, tilted back about 20 degrees toward the wearer. About 14 cm wide by 7 cm tall, name on top and score big below. The far-seat tag is a bit larger, about 18 cm wide by 9 cm tall (height is default), so it reads across the table. Scores start at 0 (default).
- Active-seat glow: a soft colored glow strip along that seat's edge of the table. Color is a warm light tone (default), never dark.
- Timer ring: upright, about 12 cm across, just above the active seat's score tag, seconds in the middle, facing the wearer.
- Round counter: a small upright disc at the table center, about 8 cm, reading for example "Round 3", facing the wearer.
- Near-edge control strip: at the near edge, slightly to the wearer's right, about 45 cm from the eyes and below eye level. Left to right: Undo, -1, +1, Next turn, plus the now chip.
  - Next turn: big, about 10 by 6 cm.
  - +1: big, about 8 by 6 cm (default). -1: smaller, about 5 by 5 cm (default). Undo: small, about 5 by 5 cm (default).
  - Now chip: small, right beside Next turn, reading for example "now: Ava 0:24", so the key info is where my eyes already rest even when the active seat is out of view.
- Setup panel (before the game only): at the near edge, in the same spot as the control strip (default), with a turn-length slider and a Start game button.

## Hands and input
Pinch only. No grabbing, no voice.
- Start game: pinch the Start game button on the setup panel.
- Turn length: slider on the setup panel, 30 seconds to 3 minutes in 15 second steps, default 60.
- Next turn: pinch the Next turn button. The glow and timer ring move to the next seat clockwise and that player's timer starts. When the turn comes back to Me, the round counter ticks up.
- Score the active player: pinch +1 (or -1 to correct). It applies to whoever's turn it is, and the score tag at their seat ticks with a small pop.
- Fix someone else's score: pinch that player's score tag to make them the selected seat for five seconds. +1 and -1 then apply to that seat. After five seconds it goes back to the active player. The selected tag shows a bright outline while selected (default).
- Pause or resume the timer: pinch the timer ring (for rules arguments and snack breaks). While paused, the ring and now chip show "paused" (default).
- Undo: pinch Undo to step the turn back one seat, and the round back if needed. The timer restarts at full length for that seat (default). Undo does not change scores.
- Targets are big and highlight when aimed at.
- Voice (if any) and the button that does the same job: none.

## When things show
- Setup panel: shows only before the game, hides on Start game.
- Control strip and now chip: show when the game starts (default), stay for the whole game.
- Score tags: always there, dim (about 40 percent) except the active seat, which is bright.
- Glow strip and timer ring: only at the active seat.
- Round counter: dim, brightens for two seconds with a soft tick when a new round starts.
- 10 seconds left: the ring turns amber and pulses gently, and the now chip turns amber too.
- Zero: the ring and chip turn red and show "time". The timer stays at zero until I pinch Next turn. It never passes the turn by itself, because at a real table people decide that.
- If something needs attention out of view: at zero a short two-note chime plays from the active seat's position (spatial sound, so I can hear which side), and the now chip by my hand mirrors the timer state at all times.

## Done criteria
Each one can be checked in Lens Studio's preview.
1. Pinching Start game hides the setup panel, and Me's seat glows with a timer ring showing the chosen turn length (60 by default).
2. Pinching Next turn moves the glow and timer ring to Ava's seat clockwise, the now chip reads "now: Ava", and the timer restarts. After Cal, the next pinch returns to Me and the round counter goes from Round 1 to Round 2.
3. Pinching +1 raises the active player's score by one on their seat tag. Pinching Ben's tag and then +1 raises Ben's score instead, and after five seconds +1 applies to the active player again.
4. Pinching Undo steps the turn back one seat (and the round back when crossing Me).
5. With a 30 second turn length, the ring and chip turn amber at 10 seconds and red with "time" plus a chime at zero, and stay there until Next turn.

## Out of scope
- Recognizing or placing on a real table. The virtual table is the stand-in.
- Recognizing people, or entering or editing player names. Names and seat order are fixed.
- Per-seat plus and minus buttons, grabbing, voice, and any custom gestures.
- Auto-passing the turn when time runs out.
- Other players seeing anything (one wearer only), and remembering a game between sessions.
- Player counts other than four, and game-specific rules or scoring.

## Risks and open questions
- The 90 cm table does not fit in the glasses' narrow view at once. The now chip and the spatial chime are the answer; check in the preview that the side seats (Ava, Cal) are never needed in view to follow the game.
- Pinching a far or side score tag to select a seat is a target over a metre away, aimed at while holding cards. Feel unproven.
- Dim tags at about 40 percent on an additive display may be hard to read in a bright room. Feel unproven.
- Table distance was given as "roughly 70 cm in front"; the brief reads that as the table center. Adjust if the near edge was meant.
- Comfort of a long game night, and hand tracking with cards in hand, can only be judged on real glasses.

## Build notes for CLAD
- Build for SPECS so it runs and can be demonstrated in Lens Studio's preview. No SPECS device is available.
- Use Spectacles Interaction Kit (SIK) and UI Kit for all interactions, so they work with the mouse in Interactive Preview and with LEAF.
- Build any stand-in exactly as described above, and keep it obvious in the scene.
- Use real-world scale in centimeters. Keep content inside the user's view during the main task.
- The display is additive: black renders as transparent. Don't rely on black or very dark content to be seen; keep text light and readable from where the user stands.
- Get the basic flow working first, then add detail.
- Write LEAF scenarios for each done criterion, run them in preview, and report which pass. Say which criteria have no test.
- Don't record, identify, or follow people.

## After the build: judge it
This part is for you, after CLAD finishes.

1. **Does it work?** Ask your agent which LEAF tests passed and which done criteria have no test.
2. **Walk around it.** Open the preview in Interactive Preview. Use WASD to move, Q and E to go down and up, and right-drag (or hold Shift) to look around. Clicking acts as a pinch. Stand where a user would and look at the task.
3. **Ask the three questions.**
   - Does it use what I'm looking at?
   - Does it put something in my space, where it belongs?
   - Does it free my hands or let me keep my eyes up?
   - Would it be just as good on a phone? If so, what would make it need the glasses?
4. **Check comfort.**
   - Everything I need is in view while I do the task. Nothing sits at the edges, behind me, or stuck to my face.
   - Every control is within reach of someone standing there.
   - Text reads easily from where I stand. No dark UI disappearing.
   - Things show when needed and get out of the way.
5. **Label what you know.** Write "logic proven" next to anything the tests and preview show working, and "feel unproven" next to anything only real glasses could tell you (comfort over time, real hand tracking, real recognition).
6. **Fix with design notes, not code.** Tell your agent what to change in design terms, for example: "Move the step card 15 cm lower and next to the pan. Make the Next button twice as big. Re-run the tests." If a fix takes under a minute, like nudging a panel, do it yourself in the scene.
7. **Submit.** Record a video under 3 minutes of your Lens in the preview, public on YouTube. Make your repo public with your Lens Studio project and this `devpost/` folder. Details are on the hackathon site: https://learn-specs.devpost.com/resources
