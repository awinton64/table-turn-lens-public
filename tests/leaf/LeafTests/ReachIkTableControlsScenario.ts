/**
 * reach_ik_table_controls
 *
 * Supplementary reachability check. It does NOT map to one of the five done
 * criteria; it is here because the brief's open risks question whether the
 * controls can actually be pinched from the wearer's seat.
 *
 * LEAF's inverse-kinematics interactor poses a full arm and head, so each
 * pinch is routed the way a real one would be: a direct poke when the control
 * is within arm's reach, a far-field ray when it is not (Ben's tag is over a
 * metre away). When a reach cannot converge, LEAF records a diagnostic and,
 * under its default policy, completes the pinch through its fallback
 * interactor so the scenario can continue. So a pass with diagnostics in the
 * LEAF report is a real finding about placement: read the report, not just the
 * pass mark.
 *
 * No test hook is used.
 */

import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {createIKInteractor} from "Leaf.lspkg/Interactors/interactor/ik/visualizer/BitmojiAvatar"
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {nextFrame, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {NAMES, SEAT_AVA, SEAT_BEN, SEAT_ME, waitForSetupScreen} from "./TableTurnLeafSupport"

const READY_TIMEOUT_MS = 10000
/** Generous: an arm reach is physically paced. */
const SELECTION_SEEN_TIMEOUT_MS = 30000

async function enabledInteractable(name: string): Promise<Interactable> {
  await waitUntil(
    () => findInteractableByName(name, undefined, true) !== undefined,
    READY_TIMEOUT_MS,
    () => `no enabled Interactable on a scene object named "${name}"`
  )
  await nextFrame()
  return findInteractableByName(name, undefined, true) as Interactable
}

@component
export class ReachIkTableControlsScenario extends Scenario {
  async run(): Promise<void> {
    const main = await waitForSetupScreen()

    // Created inside run() so LEAF can wait for the avatar hand rig to load.
    const ik = createIKInteractor()
    await ik.ready

    // ---- Start game on the setup panel (near, in front of the wearer) ----
    await ik.trigger(await enabledInteractable(NAMES.btnStartGame))
    await nextFrame()
    expect(main.getState().phase, "IK pinch on Start game should start the game").toBe("playing")
    expect(main.getState().activeSeat, "The game starts on Me's turn").toBe(SEAT_ME)

    // ---- +1 on the control strip ----
    const scoreBefore = main.getState().scores[SEAT_ME]
    await ik.trigger(await enabledInteractable(NAMES.btnPlusOne))
    await nextFrame()
    expect(main.getState().scores[SEAT_ME], "IK pinch on +1 should raise Me's score by one").toBe(scoreBefore + 1)

    // ---- Ben's seat tag, across the table ----
    // The selection only lasts five seconds and the arm takes time to return,
    // so watch for the selection while the pinch is in progress.
    const benTag = await enabledInteractable(NAMES.seatTags[SEAT_BEN])
    const benSelected = waitUntil(
      () => main.getState().selectedSeat === SEAT_BEN,
      SELECTION_SEEN_TIMEOUT_MS,
      () => "Ben's seat tag was never selected by the IK pinch"
    )
    await ik.trigger(benTag)
    await benSelected
    expect(main.getState().activeSeat, "Selecting Ben must not pass the turn").toBe(SEAT_ME)

    // ---- Next turn on the control strip ----
    await ik.trigger(await enabledInteractable(NAMES.btnNextTurn))
    await nextFrame()
    expect(main.getState().activeSeat, "IK pinch on Next turn should pass the turn to Ava").toBe(SEAT_AVA)
  }
}
