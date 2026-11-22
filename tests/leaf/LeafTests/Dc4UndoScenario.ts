/**
 * dc4_undo
 *
 * Done criterion 4: "Pinching Undo steps the turn back one seat (and the round
 * back when crossing Me)."
 *
 * No test hook is used. Every step is a pinch on BtnNextTurn or BtnUndo.
 */

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {
  chipText,
  expectRound,
  expectScores,
  expectTurnShownAt,
  NAMES,
  SEAT_AVA,
  SEAT_CAL,
  SEAT_ME,
  startGame,
  TableTurnLeafDriver,
  waitForSetupScreen
} from "./TableTurnLeafSupport"

@component
export class Dc4UndoScenario extends Scenario {
  async run(): Promise<void> {
    const main = await waitForSetupScreen()
    const driver = new TableTurnLeafDriver()

    await startGame(driver, main)
    expectTurnShownAt(main, SEAT_ME, "after Start game")
    const startRound = main.getState().round
    const scores = main.getState().scores

    // ---- Undo steps back one seat: Me -> Ava, then Undo -> Me ----
    await driver.pinch(NAMES.btnNextTurn)
    expectTurnShownAt(main, SEAT_AVA, "after Next turn")
    await driver.pinch(NAMES.btnUndo)
    expectTurnShownAt(main, SEAT_ME, "after Undo from Ava")
    expect(chipText().indexOf("now: Me") === 0, `Now chip should read "now: Me", got "${chipText()}"`).toBe(true)
    expectRound(main, startRound, "after Undo from Ava (no round change inside a round)")

    // ---- Guard: nothing to undo at the very first turn of the game ----
    await driver.pinch(NAMES.btnUndo)
    expectTurnShownAt(main, SEAT_ME, "after Undo on the first turn of Round 1")
    expectRound(main, startRound, "after Undo on the first turn of Round 1")

    // ---- Go once round the table: Ava, Ben, Cal, back to Me in the next round ----
    await driver.pinch(NAMES.btnNextTurn)
    await driver.pinch(NAMES.btnNextTurn)
    await driver.pinch(NAMES.btnNextTurn)
    expectTurnShownAt(main, SEAT_CAL, "after three Next turn pinches")
    expectRound(main, startRound, "on Cal's turn")
    await driver.pinch(NAMES.btnNextTurn)
    expectTurnShownAt(main, SEAT_ME, "after the fourth Next turn pinch")
    expectRound(main, startRound + 1, "after the turn returns to Me")

    // ---- Undo across Me: back to Cal, and the round steps back too ----
    await driver.pinch(NAMES.btnUndo)
    expectTurnShownAt(main, SEAT_CAL, "after Undo across Me")
    expect(chipText().indexOf("now: Cal") === 0, `Now chip should read "now: Cal", got "${chipText()}"`).toBe(true)
    expectRound(main, startRound, "after Undo across Me")

    // Undo only moves the turn: no score changed anywhere in this scenario.
    expectScores(main, scores, "after all Undo pinches")
  }
}
