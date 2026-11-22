/**
 * dc5_amber_red_chime
 *
 * Done criterion 5: "With a 30 second turn length, the ring and chip turn amber
 * at 10 seconds and red with 'time' plus a chime at zero, and stay there until
 * Next turn."
 *
 * TEST HOOKS, both on TableTurnMain:
 *   - setTurnLengthSeconds(30) picks the 30 second turn length on the setup
 *     panel. The slider itself is not dragged in this scenario.
 *   - advanceTimeForTest(seconds) moves the game clock without a 30 second real
 *     wait. It runs the same code path as the per-frame tick.
 * Start game and Next turn are real pinches.
 *
 * A test cannot hear. The chime is covered by chimeCount (it goes up by exactly
 * one at zero and not again while the timer stays at zero), by the chime track
 * being wired, and by the audio anchor moving to the seat that ran out. Whether
 * the sound is audible, and whether it is heard from that seat's direction, is
 * NOT covered here and needs a listen.
 *
 * The amber and red steps below run without any await between the clock jump
 * and the assertions, so no real frame can tick in between and the thresholds
 * are checked exactly.
 */

import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {SEAT_POSES} from "../Scripts/TableTurnSceneContracts"
import {
  chipText,
  expectRound,
  expectTurnShownAt,
  expectWarningColours,
  expectWorldPosition,
  NAMES,
  requireObject,
  SEAT_AVA,
  SEAT_ME,
  startGame,
  TableTurnLeafDriver,
  textOf,
  timerLabelText,
  waitForSetupScreen
} from "./TableTurnLeafSupport"

@component
export class Dc5AmberRedChimeScenario extends Scenario {
  async run(): Promise<void> {
    const main = await waitForSetupScreen()
    const driver = new TableTurnLeafDriver()

    // ---- 30 second turn length ----
    // TEST HOOK: choose the turn length without dragging the slider.
    main.setTurnLengthSeconds(30)
    expect(main.getState().turnLengthSec, "Turn length after choosing 30 seconds").toBe(30)
    expect(
      textOf(NAMES.turnLengthReadout, requireObject(NAMES.setupPanelRoot)),
      "Turn length readout on the setup panel"
    ).toBe("30 s")
    expect(main.amberThresholdSec, "Amber threshold on TableTurnMain, in seconds").toBe(10)

    const chimesAtStart = main.getState().chimeCount
    expect(chimesAtStart, "No chime has played before the game starts").toBe(0)

    await startGame(driver, main)
    expectTurnShownAt(main, SEAT_ME, "after Start game")
    const round = main.getState().round
    expect(main.getState().secondsLeft, "Seconds left right after Start game").toBeWithinRange(27, 30)
    expect(Number(timerLabelText()), "Timer ring label right after Start game").toBeWithinRange(28, 30)
    expect(main.getState().timerState, "Timer state at the start of the turn").toBe("normal")
    expectWarningColours(main, "normal", "at the start of the turn")

    // ---- Just above 10 seconds: still normal ----
    // TEST HOOK: jump to 10.25 seconds left.
    main.advanceTimeForTest(main.getState().secondsLeft - 10.25)
    expect(main.getState().secondsLeft, "Seconds left just above the amber threshold").toBeCloseTo(10.25, 1)
    expect(main.getState().timerState, "Timer state at 10.25 seconds left").toBe("normal")
    expect(timerLabelText(), "Timer label at 10.25 seconds left").toBe("11")
    expect(chipText(), "Now chip at 10.25 seconds left").toBe("now: Me 0:11")
    expectWarningColours(main, "normal", "at 10.25 seconds left")

    // ---- 10 seconds on the ring: amber ----
    // TEST HOOK: half a second more, to 9.75 seconds left (the ring reads 10).
    main.advanceTimeForTest(0.5)
    expect(main.getState().secondsLeft, "Seconds left just inside the amber threshold").toBeCloseTo(9.75, 1)
    expect(main.getState().timerState, "Timer state when the ring reads 10").toBe("amber")
    expect(timerLabelText(), "Timer label when the ring turns amber").toBe("10")
    expect(chipText(), "Now chip when it turns amber").toBe("now: Me 0:10")
    expectWarningColours(main, "amber", "when the ring reads 10")
    expect(main.getState().chimeCount, "No chime while amber").toBe(chimesAtStart)

    // ---- Just above zero: still amber, no chime yet ----
    // TEST HOOK: jump to a quarter of a second left.
    main.advanceTimeForTest(main.getState().secondsLeft - 0.25)
    expect(main.getState().timerState, "Timer state a quarter second before zero").toBe("amber")
    expect(timerLabelText(), "Timer label a quarter second before zero").toBe("1")
    expect(main.getState().chimeCount, "No chime before zero").toBe(chimesAtStart)

    // ---- Zero: red, "time", one chime ----
    // TEST HOOK: half a second more takes the clock to zero.
    main.advanceTimeForTest(0.5)
    expect(main.getState().secondsLeft, "Seconds left at zero").toBe(0)
    expect(main.getState().timerState, "Timer state at zero").toBe("red")
    expect(timerLabelText(), "Timer label at zero").toBe("time")
    expect(chipText(), "Now chip at zero").toBe("now: Me time")
    expectWarningColours(main, "red", "at zero")
    expect(main.getState().chimeCount, "The chime should fire once when the timer reaches zero").toBe(
      chimesAtStart + 1
    )
    // The chime must have a sound to play, and it is played from the seat that ran out.
    expect(
      main.timeUpChimeTrack === undefined || isNull(main.timeUpChimeTrack),
      "TableTurnMain.timeUpChimeTrack is not wired, so the time-up chime is silent"
    ).toBe(false)
    expect(
      isNull(main.seatAudioAnchor.getComponent("Component.AudioComponent")),
      "SeatAudioAnchor should carry the chime's AudioComponent"
    ).toBe(false)
    expectWorldPosition(
      main.seatAudioAnchor,
      SEAT_POSES[SEAT_ME].tagPositionCm,
      "Chime audio anchor at Me's seat tag"
    )

    // ---- It stays there: no second chime, and the turn does not pass by itself ----
    // TEST HOOK: five more seconds of game time, then some real frames as well.
    main.advanceTimeForTest(5)
    await sleep(700)
    expectTurnShownAt(main, SEAT_ME, "five seconds after zero (the turn must not pass by itself)")
    expectRound(main, round, "five seconds after zero")
    expect(main.getState().secondsLeft, "Seconds left stays at zero").toBe(0)
    expect(main.getState().timerState, "Timer state stays red").toBe("red")
    expect(timerLabelText(), "Timer label stays on 'time'").toBe("time")
    expect(chipText(), "Now chip stays on 'time'").toBe("now: Me time")
    expectWarningColours(main, "red", "five seconds after zero")
    expect(main.getState().chimeCount, "The chime must not repeat while the timer stays at zero").toBe(
      chimesAtStart + 1
    )

    // ---- Next turn clears it ----
    await driver.pinch(NAMES.btnNextTurn)
    expectTurnShownAt(main, SEAT_AVA, "after Next turn at zero")
    expect(main.getState().timerState, "Timer state after Next turn").toBe("normal")
    expect(main.getState().secondsLeft, "Ava's timer restarts at the 30 second turn length").toBeWithinRange(27, 30)
    expectWarningColours(main, "normal", "after Next turn at zero")
    expect(main.getState().chimeCount, "Next turn must not play the chime").toBe(chimesAtStart + 1)

    // ---- The chime is armed again for the new turn and follows the seat ----
    // TEST HOOK: run Ava's clock out.
    main.advanceTimeForTest(main.getState().secondsLeft + 1)
    expect(main.getState().timerState, "Timer state when Ava runs out").toBe("red")
    expect(chipText(), "Now chip when Ava runs out").toBe("now: Ava time")
    expect(main.getState().chimeCount, "The chime should fire once more for Ava's turn").toBe(chimesAtStart + 2)
    expectWorldPosition(
      main.seatAudioAnchor,
      SEAT_POSES[SEAT_AVA].tagPositionCm,
      "Chime audio anchor at Ava's seat tag"
    )
  }
}
