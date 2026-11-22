/**
 * dc1_start_game
 *
 * Done criterion 1: "Pinching Start game hides the setup panel, and Me's seat
 * glows with a timer ring showing the chosen turn length (60 by default)."
 *
 * No test hook is used. The only input is one pinch on BtnStartGame.
 */

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {
  expectRound,
  expectScores,
  expectTurnShownAt,
  NAMES,
  requireObject,
  SEAT_ME,
  startGame,
  TableTurnLeafDriver,
  textOf,
  timerLabelText,
  waitForSetupScreen
} from "./TableTurnLeafSupport"

@component
export class Dc1StartGameScenario extends Scenario {
  async run(): Promise<void> {
    const main = await waitForSetupScreen()
    const driver = new TableTurnLeafDriver()

    const setupPanel = requireObject(NAMES.setupPanelRoot)
    const controlStrip = requireObject(NAMES.controlStripRoot)
    const timerLabel = requireObject(NAMES.timerLabel, requireObject(NAMES.timerRingRoot))

    // ---- Before: only the setup panel shows, with the default turn length ----
    const before = main.getState()
    expect(before.turnLengthSec, "Default turn length in state").toBe(60)
    expect(textOf(NAMES.turnLengthReadout, setupPanel), "Turn length readout on the setup panel").toBe("60 s")
    expect(setupPanel.enabled, "Setup panel should show before the game starts").toBe(true)
    expect(controlStrip.enabled, "Control strip should be hidden before the game starts").toBe(false)
    expect(main.seatGlow.isEnabledInHierarchy, "SeatGlow should be hidden before the game starts").toBe(false)
    expect(timerLabel.isEnabledInHierarchy, "Timer ring should be hidden before the game starts").toBe(false)

    // ---- Pinch Start game ----
    await startGame(driver, main)

    // ---- After: setup panel hidden, control strip shown ----
    expect(setupPanel.enabled, "Pinching Start game should hide the setup panel").toBe(false)
    expect(controlStrip.enabled, "Pinching Start game should show the control strip").toBe(true)

    // Me's seat glows, the timer ring sits at Me's seat, the chip reads "now: Me m:ss".
    expectTurnShownAt(main, SEAT_ME, "after Start game")

    // The ring shows the chosen turn length. The countdown is already running,
    // so allow the few frames the pinch took: the label must read 58 to 60 and
    // must match the state's whole seconds exactly (checked in expectTurnShownAt).
    const after = main.getState()
    expect(after.turnLengthSec, "Turn length after Start game").toBe(60)
    expect(after.secondsLeft, "Seconds left right after Start game").toBeWithinRange(57, 60)
    expect(after.timerState, "Timer state right after Start game").toBe("normal")
    expect(after.paused, "Timer should be running after Start game").toBe(false)
    expect(Number(timerLabelText()), "Timer ring label right after Start game").toBeWithinRange(58, 60)

    // A new game starts at Round 1 with every score at zero.
    expectRound(main, 1, "after Start game")
    expectScores(main, [0, 0, 0, 0], "after Start game")
    expect(after.selectedSeat, "No seat tag is selected at the start").toBeNull()
  }
}
