/**
 * dc3_score_and_seat_select
 *
 * Done criterion 3: "Pinching +1 raises the active player's score by one on
 * their seat tag. Pinching Ben's tag and then +1 raises Ben's score instead,
 * and after five seconds +1 applies to the active player again."
 *
 * TEST HOOK: TableTurnMain.advanceTimeForTest() is used once the seat is
 * selected, to move the game clock past the five second selection window
 * without a real wait. It runs the same code path as the per-frame tick. Every
 * score change and the seat selection itself are real pinches.
 */

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {
  expectScores,
  expectTurnShownAt,
  NAMES,
  SEAT_BEN,
  SEAT_ME,
  seatTagBorderSize,
  startGame,
  TableTurnLeafDriver,
  waitForSetupScreen
} from "./TableTurnLeafSupport"

@component
export class Dc3ScoreAndSeatSelectScenario extends Scenario {
  async run(): Promise<void> {
    const main = await waitForSetupScreen()
    const driver = new TableTurnLeafDriver()

    await startGame(driver, main)
    expectTurnShownAt(main, SEAT_ME, "after Start game")

    // Baseline: assert changes relative to whatever the scores are now.
    const scores = main.getState().scores
    expectScores(main, scores, "baseline")
    expect(main.getState().selectedSeat, "No seat is selected at the start").toBeNull()
    const benBorderUnselected = seatTagBorderSize(SEAT_BEN)

    // ---- +1 with nothing selected: the active player (Me) scores ----
    await driver.pinch(NAMES.btnPlusOne)
    scores[SEAT_ME] += 1
    expectScores(main, scores, "after +1 on Me's turn")

    // ---- Pinch Ben's tag: Ben becomes the target, the turn does not move ----
    await driver.pinch(NAMES.seatTags[SEAT_BEN])
    expect(main.getState().selectedSeat, "Pinching Ben's tag should select seat 2 (Ben)").toBe(SEAT_BEN)
    expect(main.getState().activeSeat, "Selecting Ben must not pass the turn").toBe(SEAT_ME)
    expect(
      seatTagBorderSize(SEAT_BEN),
      "Ben's tag outline should be thicker while Ben is selected"
    ).toBeGreaterThan(benBorderUnselected)
    expectScores(main, scores, "after selecting Ben (no score change yet)")

    // ---- +1 while Ben is selected: Ben scores, Me does not ----
    await driver.pinch(NAMES.btnPlusOne)
    scores[SEAT_BEN] += 1
    expectScores(main, scores, "after +1 with Ben selected")
    expect(main.getState().activeSeat, "Scoring for Ben must not pass the turn").toBe(SEAT_ME)

    // ---- The selection lasts five seconds ----
    expect(main.seatSelectSec, "Seat selection window on TableTurnMain, in seconds").toBe(5)
    // TEST HOOK: two seconds of game time. With the real time the pinches took
    // this is still well inside the five second window.
    main.advanceTimeForTest(2)
    expect(main.getState().selectedSeat, "Ben should still be selected inside the five second window").toBe(SEAT_BEN)
    // TEST HOOK: 3.5 more seconds, 5.5 in total since the tag pinch at the
    // earliest, so the window has closed whatever the frame timing was.
    main.advanceTimeForTest(3.5)
    expect(main.getState().selectedSeat, "The selection should clear after five seconds").toBeNull()
    expect(
      seatTagBorderSize(SEAT_BEN),
      "Ben's tag outline should return to normal once the selection clears"
    ).toBeLessThan(benBorderUnselected + 0.01)
    expect(main.getState().activeSeat, "The turn should still be Me's").toBe(SEAT_ME)
    expectScores(main, scores, "after the selection window closes (no score change)")

    // ---- +1 again: back to the active player (Me), Ben unchanged ----
    await driver.pinch(NAMES.btnPlusOne)
    scores[SEAT_ME] += 1
    expectScores(main, scores, "after +1 once the selection has cleared")
  }
}
