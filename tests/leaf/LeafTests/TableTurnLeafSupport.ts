/**
 * TableTurnLeafSupport
 *
 * Shared helpers for the Table Turn LEAF scenarios (test code only, not a
 * component and never attached to the scene).
 *
 *   - TableTurnLeafDriver: a LEAF interactor that pinches the Lens's real
 *     InteractionKit / UIKit interactables by scene object name.
 *   - Readers and assertions for what the wearer sees: seat glow, timer ring,
 *     now chip, round label, seat tag scores and the warning colours.
 *
 * The scenarios read state through TableTurnMain.getState() and compare it with
 * the scene (enabled flags, world positions, Text strings, colours). The game
 * scripts are imported read-only; nothing here changes them.
 */

import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {
  DEFAULT_EVENT_TIMEOUT_MS,
  findSceneObjectByName,
  nextFrame,
  waitUntil
} from "Leaf.lspkg/Utils/common/Utils"
import {TableTurnMain} from "../Scripts/TableTurnMain"
import {SEAT_COUNT, SEAT_POSES, Vec3Cm} from "../Scripts/TableTurnSceneContracts"
import {TableTurnSnapshot} from "../Scripts/TableTurnState"

// ---- Scene names (all confirmed in the game scripts and the authored scene) ----

export const NAMES = {
  mainRoot: "TableTurnRoot",
  setupPanelRoot: "SetupPanelRoot",
  controlStripRoot: "ControlStripRoot",
  seatGlow: "SeatGlow",
  timerRingRoot: "TimerRingRoot",
  timerLabel: "TimerLabel",
  roundDiscRoot: "RoundDiscRoot",
  roundLabel: "RoundLabel",
  nowChipText: "NowChipText",
  turnLengthReadout: "TurnLengthReadout",
  scoreText: "ScoreText",
  seatTagPlate: "Plate",
  btnStartGame: "BtnStartGame",
  btnUndo: "BtnUndo",
  btnMinusOne: "BtnMinusOne",
  btnPlusOne: "BtnPlusOne",
  btnNextTurn: "BtnNextTurn",
  seatTags: ["SeatTagMe", "SeatTagAva", "SeatTagBen", "SeatTagCal"]
}

export const SEAT_ME = 0
export const SEAT_AVA = 1
export const SEAT_BEN = 2
export const SEAT_CAL = 3

/** How long to wait for an interactable to exist and be enabled. */
const READY_TIMEOUT_MS = 10000
/** Allowed distance between an object and its expected seat pose, in cm. */
const POSITION_TOLERANCE_CM = 0.5
/** Allowed per-channel colour difference (0..1). */
const COLOUR_TOLERANCE = 0.03

// Text colours used by the timer label and the now chip (UI doctrine values).
const TEXT_NORMAL = new vec4(1.0, 0.96, 0.88, 1)
const TEXT_AMBER = new vec4(1.0, 0.69, 0.2, 1)
const TEXT_RED = new vec4(1.0, 0.36, 0.3, 1)
// Ring mesh tint while the timer is neither amber, red nor paused.
const RING_NORMAL = new vec4(1.0, 0.96, 0.88, 1)

export type WarningState = "normal" | "amber" | "red"

// ---- Interactor ----

/**
 * Pinches the Lens's real interactables through InteractionKit: hover, trigger
 * start, trigger end, hover exit, the same event sequence a hand pinch produces.
 */
export class TableTurnLeafDriver extends DefaultLeafInteractor {
  constructor() {
    super("TableTurnLeafInteractor")
    // Fail with a named event instead of waiting forever if InteractionKit
    // never delivers a hover or trigger event.
    this.eventTimeoutMs = DEFAULT_EVENT_TIMEOUT_MS
  }

  /** Pinch the enabled Interactable on the scene object called `name`. */
  async pinch(name: string): Promise<void> {
    await waitUntil(
      () => findInteractableByName(name, undefined, true) !== undefined,
      READY_TIMEOUT_MS,
      () => `no enabled Interactable on a scene object named "${name}"`
    )
    // One frame so a control that was only just shown has finished its start-up.
    await nextFrame()
    const target = findInteractableByName(name, undefined, true) as Interactable
    await this.trigger(target)
    await nextFrame()
  }
}

// ---- Lookups ----

export function requireObject(name: string, root?: SceneObject): SceneObject {
  const found = findSceneObjectByName(name, root)
  if (found === undefined || isNull(found)) {
    throw new Error(`SceneObject "${name}" not found` + (root ? ` under "${root.name}"` : ""))
  }
  return found
}

export function requireText(name: string, root?: SceneObject): Text {
  const text = requireObject(name, root).getComponent("Component.Text") as Text
  if (isNull(text)) {
    throw new Error(`SceneObject "${name}" has no Text component`)
  }
  return text
}

export function textOf(name: string, root?: SceneObject): string {
  return requireText(name, root).text
}

export function getMain(): TableTurnMain {
  const root = requireObject(NAMES.mainRoot)
  const main = root.getComponent(TableTurnMain.getTypeName()) as TableTurnMain
  if (isNull(main)) {
    throw new Error(`"${NAMES.mainRoot}" has no TableTurnMain component`)
  }
  return main
}

/** The score Text on one seat's tag. */
export function seatScoreText(seat: number): string {
  return textOf(NAMES.scoreText, requireObject(NAMES.seatTags[seat]))
}

/** Outline thickness of one seat's tag plate, in cm (thicker while selected). */
export function seatTagBorderSize(seat: number): number {
  const plate = requireObject(NAMES.seatTagPlate, requireObject(NAMES.seatTags[seat]))
  const scripts = plate.getComponents("Component.ScriptComponent") as any[]
  for (let i = 0; i < scripts.length; i++) {
    const size = scripts[i].borderSize
    if (typeof size === "number") {
      return size
    }
  }
  throw new Error(`"${NAMES.seatTags[seat]}/${NAMES.seatTagPlate}" has no component with a borderSize`)
}

export function chipText(): string {
  return textOf(NAMES.nowChipText, requireObject(NAMES.controlStripRoot))
}

export function timerLabelText(): string {
  return textOf(NAMES.timerLabel, requireObject(NAMES.timerRingRoot))
}

export function roundLabelText(): string {
  return textOf(NAMES.roundLabel, requireObject(NAMES.roundDiscRoot))
}

// ---- Expected strings, written independently of the game's own formatters ----

function wholeSecondsLeft(s: TableTurnSnapshot): number {
  return Math.max(0, Math.ceil(s.secondsLeft))
}

/** What the ring label should read: whole seconds, "paused" or "time". */
export function expectedRingText(s: TableTurnSnapshot): string {
  if (s.timerState === "paused") return "paused"
  if (s.timerState === "red") return "time"
  return "" + wholeSecondsLeft(s)
}

/** What the now chip should show after the name: "m:ss", "paused" or "time". */
export function expectedClockText(s: TableTurnSnapshot): string {
  if (s.timerState === "paused") return "paused"
  if (s.timerState === "red") return "time"
  const total = wholeSecondsLeft(s)
  const seconds = total % 60
  return Math.floor(total / 60) + ":" + (seconds < 10 ? "0" : "") + seconds
}

// ---- Assertions ----

export function expectWorldPosition(obj: SceneObject, expected: Vec3Cm, what: string): void {
  const p = obj.getTransform().getWorldPosition()
  const distance = p.distance(new vec3(expected.x, expected.y, expected.z))
  expect(
    distance,
    `${what}: expected world position (${expected.x}, ${expected.y}, ${expected.z}) cm, ` +
      `got (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}) cm. Distance in cm`
  ).toBeLessThan(POSITION_TOLERANCE_CM)
}

function expectRgbClose(actual: vec4, expected: vec4, what: string): void {
  const worst = Math.max(
    Math.abs(actual.x - expected.x),
    Math.abs(actual.y - expected.y),
    Math.abs(actual.z - expected.z)
  )
  expect(
    worst,
    `${what}: expected rgb (${expected.x.toFixed(2)}, ${expected.y.toFixed(2)}, ${expected.z.toFixed(2)}), ` +
      `got (${actual.x.toFixed(2)}, ${actual.y.toFixed(2)}, ${actual.z.toFixed(2)}). Largest channel difference`
  ).toBeLessThan(COLOUR_TOLERANCE)
}

function collectMeshVisuals(obj: SceneObject, out: RenderMeshVisual[]): void {
  const found = obj.getComponents("Component.RenderMeshVisual")
  for (let i = 0; i < found.length; i++) {
    out.push(found[i])
  }
  for (let i = 0; i < obj.getChildrenCount(); i++) {
    collectMeshVisuals(obj.getChild(i), out)
  }
}

/** Current tint of the timer ring mesh (the material's baseColor). */
export function ringMeshColour(main: TableTurnMain): vec4 {
  const visuals: RenderMeshVisual[] = []
  collectMeshVisuals(main.timerRingMesh, visuals)
  if (visuals.length === 0) {
    throw new Error("No RenderMeshVisual under TableTurnMain.timerRingMesh, so the ring cannot change colour")
  }
  const colour = (visuals[0].mainMaterial.mainPass as any).baseColor
  if (colour === undefined || colour === null) {
    throw new Error("The timer ring material has no baseColor property, so the ring cannot change colour")
  }
  return colour as vec4
}

/**
 * The ring label, the ring mesh and the now chip all carry the colour for
 * `state`. The ring mesh amber and red come from TableTurnMain's Inspector
 * colours, so they are read from the component.
 */
export function expectWarningColours(main: TableTurnMain, state: WarningState, where: string): void {
  const textColour = state === "amber" ? TEXT_AMBER : state === "red" ? TEXT_RED : TEXT_NORMAL
  const ringColour = state === "amber" ? main.amberColor : state === "red" ? main.redColor : RING_NORMAL

  const label = requireText(NAMES.timerLabel, requireObject(NAMES.timerRingRoot))
  expectRgbClose(label.textFill.color, textColour, `${where}: timer label colour (${state})`)

  const chip = requireText(NAMES.nowChipText, requireObject(NAMES.controlStripRoot))
  expectRgbClose(chip.textFill.color, textColour, `${where}: now chip colour (${state})`)

  expectRgbClose(ringMeshColour(main), ringColour, `${where}: timer ring mesh colour (${state})`)
}

/**
 * Everything the wearer sees for "it is this seat's turn": the glow strip and
 * the timer ring sit at the seat, the ring label shows the time left and the
 * now chip names the player. State and view are read in the same frame, so the
 * comparison does not depend on how much real time has passed.
 */
export function expectTurnShownAt(main: TableTurnMain, seat: number, where: string): void {
  const s = main.getState()
  const pose = SEAT_POSES[seat]

  expect(s.phase, `${where}: phase`).toBe("playing")
  expect(s.activeSeat, `${where}: active seat (0 Me, 1 Ava, 2 Ben, 3 Cal)`).toBe(seat)

  const glow = main.seatGlow
  expect(glow.name, `${where}: TableTurnMain.seatGlow should be the SeatGlow root`).toBe(NAMES.seatGlow)
  expect(glow.isEnabledInHierarchy, `${where}: SeatGlow should be visible`).toBe(true)
  expectWorldPosition(glow, pose.glowPositionCm, `${where}: SeatGlow at ${pose.name}'s seat`)

  const ringRoot = requireObject(NAMES.timerRingRoot)
  expectWorldPosition(ringRoot, pose.timerPositionCm, `${where}: timer ring at ${pose.name}'s seat`)
  expect(main.timerRingMesh.isEnabledInHierarchy, `${where}: timer ring mesh should be visible`).toBe(true)

  const label = requireObject(NAMES.timerLabel, ringRoot)
  expect(label.isEnabledInHierarchy, `${where}: timer label should be visible`).toBe(true)
  expect(timerLabelText(), `${where}: timer label text`).toBe(expectedRingText(s))

  const chip = requireObject(NAMES.nowChipText, requireObject(NAMES.controlStripRoot))
  expect(chip.isEnabledInHierarchy, `${where}: now chip should be visible`).toBe(true)
  expect(chipText(), `${where}: now chip text`).toBe("now: " + pose.name + " " + expectedClockText(s))
}

/** Round counter in state and on the round disc label. */
export function expectRound(main: TableTurnMain, round: number, where: string): void {
  expect(main.getState().round, `${where}: round in state`).toBe(round)
  expect(roundLabelText(), `${where}: round label`).toBe("Round " + round)
}

/** Every seat's score in state matches `scores`, and so does each tag's Text. */
export function expectScores(main: TableTurnMain, scores: number[], where: string): void {
  const actual = main.getState().scores
  for (let seat = 0; seat < SEAT_COUNT; seat++) {
    const name = SEAT_POSES[seat].name
    expect(actual[seat], `${where}: ${name}'s score in state`).toBe(scores[seat])
    expect(seatScoreText(seat), `${where}: ${name}'s score on the seat tag`).toBe("" + scores[seat])
  }
}

// ---- Flow steps ----

/**
 * Waits for the Lens to finish starting and checks it is on the setup panel.
 * LEAF resets the Lens before every preview run, so each scenario starts here.
 */
export async function waitForSetupScreen(): Promise<TableTurnMain> {
  await waitUntil(
    () => findSceneObjectByName(NAMES.mainRoot) !== undefined,
    READY_TIMEOUT_MS,
    () => `scene object "${NAMES.mainRoot}" not found`
  )
  const main = getMain()
  expect(
    main.getState().phase,
    "Precondition: the scenario needs a freshly reset Lens on the setup panel " +
      "(LEAF preview runs reset the Lens; device runs do not)"
  ).toBe("setup")
  await waitUntil(
    () => findInteractableByName(NAMES.btnStartGame, undefined, true) !== undefined,
    READY_TIMEOUT_MS,
    () => `"${NAMES.btnStartGame}" never became an enabled Interactable`
  )
  await nextFrame()
  return main
}

/** Pinches Start game and waits for the control strip buttons to be usable. */
export async function startGame(driver: TableTurnLeafDriver, main: TableTurnMain): Promise<void> {
  await driver.pinch(NAMES.btnStartGame)
  expect(main.getState().phase, "Pinching Start game should start the game").toBe("playing")
  // The control strip is hidden until now; its buttons finish start-up once shown.
  await waitUntil(
    () => findInteractableByName(NAMES.btnNextTurn, undefined, true) !== undefined,
    READY_TIMEOUT_MS,
    () => `"${NAMES.btnNextTurn}" never became an enabled Interactable after Start game`
  )
  await nextFrame()
}
