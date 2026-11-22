/**
 * dc2_next_turn_and_round
 *
 * Done criterion 2: "Pinching Next turn moves the glow and timer ring to Ava's
 * seat clockwise, the now chip reads 'now: Ava', and the timer restarts. After
 * Cal, the next pinch returns to Me and the round counter goes from Round 1 to
 * Round 2."
 *
 * No test hook is used. The scenario waits two real seconds so the countdown
 * has visibly run before the first Next turn pinch restarts it.
 */

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {
  chipText,
  expectRound,
  expectTurnShownAt,
  NAMES,
  SEAT_AVA,
  SEAT_BEN,
  SEAT_CAL,
  SEAT_ME,
  startGame,
  TableTurnLeafDriver,
  waitForSetupScreen
} from "./TableTurnLeafSupport"

@component
export class Dc2NextTurnAndRoundScenario extends Scenario {
  async run(): Promise<void> {
    const main = await waitForSetupScreen()
    const driver = new TableTurnLeafDriver()

    await startGame(driver, main)
    expectTurnShownAt(main, SEAT_ME, "after Start game")
    expectRound(main, 1, "after Start game")

    const turnLength = main.getState().turnLengthSec
    const startRound = main.getState().round

    // Let Me's countdown run for two real seconds so a restart is observable.
    await sleep(2000)
    const beforeNext = main.getState().secondsLeft
    expect(beforeNext, "Me's timer should have counted down before Next turn").toBeLessThan(turnLength - 1.5)

    // ---- Next turn: Me -> Ava ----
    await driver.pinch(NAMES.btnNextTurn)
    expectTurnShownAt(main, SEAT_AVA, "after the first Next turn")
    expect(chipText().indexOf("now: Ava") === 0, `Now chip should read "now: Ava", got "${chipText()}"`).toBe(true)
    // Clockwise seen from above with the wearer at the near edge facing -Z:
    // Ava is on the wearer's left (negative X).
    expect(
      main.seatGlow.getTransform().getWorldPosition().x,
      "SeatGlow should be on the wearer's left (Ava) after the first Next turn"
    ).toBeLessThan(-20)
    // The timer restarted: it is back near the full turn length and running.
    const afterNext = main.getState()
    expect(afterNext.secondsLeft, "Ava's timer should restart at the full turn length").toBeGreaterThan(
      turnLength - 1.5
    )
    expect(afterNext.secondsLeft, "Ava's timer should not exceed the turn length").toBeWithinRange(0, turnLength)
    expect(afterNext.paused, "Ava's timer should be running").toBe(false)
    expect(afterNext.timerState, "Ava's timer state").toBe("normal")
    expectRound(main, startRound, "on Ava's turn")

    // ---- Next turn: Ava -> Ben (far side, most negative Z) ----
    await driver.pinch(NAMES.btnNextTurn)
    expectTurnShownAt(main, SEAT_BEN, "after the second Next turn")
    expect(
      main.seatGlow.getTransform().getWorldPosition().z,
      "SeatGlow should be on the far side of the table (Ben)"
    ).toBeLessThan(-90)
    expectRound(main, startRound, "on Ben's turn")

    // ---- Next turn: Ben -> Cal (wearer's right, positive X) ----
    await driver.pinch(NAMES.btnNextTurn)
    expectTurnShownAt(main, SEAT_CAL, "after the third Next turn")
    expect(
      main.seatGlow.getTransform().getWorldPosition().x,
      "SeatGlow should be on the wearer's right (Cal)"
    ).toBeGreaterThan(20)
    // Still the first round until the turn passes Cal.
    expectRound(main, startRound, "on Cal's turn")

    // ---- Next turn: Cal -> Me, and the round counter goes up by one ----
    await driver.pinch(NAMES.btnNextTurn)
    expectTurnShownAt(main, SEAT_ME, "after the fourth Next turn")
    expect(chipText().indexOf("now: Me") === 0, `Now chip should read "now: Me", got "${chipText()}"`).toBe(true)
    expectRound(main, startRound + 1, "after the turn returns to Me")
    expect(startRound, "The game should have started at Round 1").toBe(1)
    expect(main.getState().secondsLeft, "Me's timer should restart for the new round").toBeGreaterThan(
      turnLength - 1.5
    )
  }
}
