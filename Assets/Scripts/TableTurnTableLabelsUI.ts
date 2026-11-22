// TableTurnTableLabelsUI.ts
//
// Passive view for the two table-top label surfaces:
//   * TimerRingRoot: the countdown label inside the 12 cm ring mesh, the pinch
//     target covering the ring, and the root's world pose per seat.
//   * RoundDiscRoot: the "Round <n>" label on the 8 cm disc mesh.
//
// It renders what is pushed and reports intent (onTimerPinched). No domain state.
//
// Hard rules for this module:
//   * The roots are scene-authored. They are never created, disabled, scaled or
//     given a Canvas here. The only root transform ever written is the
//     TimerRingRoot world pose in moveTimerToSeat().
//   * Each root also holds a 3D mesh child owned by another step. This module
//     never restyles or reparents it. setTimerVisible() only toggles `.enabled`
//     on the direct children of TimerRingRoot (mesh included), never the root.
//   * The round flash runs from this component's own UpdateEvent, so the
//     SceneObject carrying this component must stay enabled.

import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import {applyTextRole} from "./UIKitHelpers"

type TimerState = "normal" | "amber" | "red" | "paused"

// Root and child names (tests and the scripts step target these by name).
const TIMER_ROOT_NAME = "TimerRingRoot"
const ROUND_ROOT_NAME = "RoundDiscRoot"
const TIMER_LABEL_NAME = "TimerLabel"
const TIMER_TARGET_NAME = "TimerRingTarget"
const ROUND_LABEL_NAME = "RoundLabel"

// Shared colours (doctrine).
const WARM_WHITE = new vec4(1.0, 0.96, 0.88, 1)
const AMBER = new vec4(1.0, 0.69, 0.2, 1)
const CORAL_RED = new vec4(1.0, 0.36, 0.3, 1)
const PAUSED = new vec4(1.0, 0.96, 0.88, 0.6)

const ROUND_DIM_ALPHA = 0.6
const ROUND_BRIGHT_ALPHA = 1.0

// Geometry, in cm.
const TIMER_RING_SIZE = 12 // ring mesh outer extent, also the pinch target extent
const TIMER_RING_DEPTH = 1
const TIMER_HOLE_WIDTH = 8 // open centre of the ring: the text must fit inside it
const TIMER_LABEL_Z_LIFT = 0.6
const ROUND_LABEL_WIDTH = 7 // usable width on the 8 cm disc
const ROUND_LABEL_Z_LIFT = 0.5

// Text fit (doctrine): Text.size is an em-square number, cm = size / 43.886,
// glyph advance is about 0.55 em per character, and the longest string must fit
// inside the surface width minus 1 cm.
const SIZE_PER_CM = 43.886
const ADVANCE_PER_EM = 0.55
const FIT_MARGIN_CM = 1
const TIMER_DIGITS_MAX_EM_CM = 2.8 // "180" is about 4.6 cm wide in the 8 cm hole
const TIMER_WORDS_MAX_EM_CM = 1.8 // "paused" is about 5.9 cm wide in the 8 cm hole
const ROUND_MAX_EM_CM = 1.5 // "Round 99" resolves to about 1.36 cm em, 6 cm wide
const TIMER_DIGITS_MIN_CHARS = 3 // "180"
const TIMER_WORDS_MIN_CHARS = 6 // "paused"
const ROUND_MIN_CHARS = 8 // "Round 99"

const HOVER_SCALE = 1.08

// Seat table: TimerRingRoot WORLD pose per seat (cm, yaw in degrees).
// 0 Me, 1 Ava, 2 Ben, 3 Cal. Matches SEAT_POSES.timerPositionCm in TableTurnSceneContracts.
// The ring centre sits 15.5 cm above the tag centre (16.5 for Ben's taller tag), so the
// 12 cm ring clears the top of the tilted tag by about 6 cm.
const SEAT_TIMER_POSES: {position: vec3; yawDeg: number}[] = [
  {position: new vec3(-26, -25, -29), yawDeg: 40},
  {position: new vec3(-41, -25, -70), yawDeg: 30},
  {position: new vec3(0, -23, -111), yawDeg: 0},
  {position: new vec3(41, -25, -70), yawDeg: -30}
]

function fitTextSize(chars: number, widthCm: number, maxEmCm: number): number {
  const count = Math.max(1, chars)
  const fitEmCm = (widthCm - FIT_MARGIN_CM) / (count * ADVANCE_PER_EM)
  return Math.min(maxEmCm, fitEmCm) * SIZE_PER_CM
}

function stateColor(state: TimerState): vec4 {
  switch (state) {
    case "amber":
      return AMBER
    case "red":
      return CORAL_RED
    case "paused":
      return PAUSED
    default:
      return WARM_WHITE
  }
}

@component
export class TableTurnTableLabelsUI extends BaseScriptComponent {
  @input
  @allowUndefined
  @hint("Scene-authored TimerRingRoot. Falls back to a name search when unset.")
  timerRingRoot: SceneObject

  @input
  @allowUndefined
  @hint("Scene-authored RoundDiscRoot. Falls back to a name search when unset.")
  roundDiscRoot: SceneObject

  private readonly onTimerPinchedEvent = new Event<void>()
  public readonly onTimerPinched: PublicApi<void> = this.onTimerPinchedEvent.publicApi()

  // Resolved scene objects (null when that half failed closed).
  private timerRoot: SceneObject | null = null
  private roundRoot: SceneObject | null = null
  private timerLabelObject: SceneObject | null = null
  private timerText: Text | null = null
  private roundText: Text | null = null

  // Pushed view state.
  private timerVisible: boolean = false
  private timerValue: string = ""
  private timerState: TimerState = "normal"
  private timerHovered: boolean = false
  private roundNumber: number = 1
  private flashRemaining: number = 0

  // Canvas controllers are held so they are not collected while the labels live.
  private timerCanvas: CanvasController | null = null
  private roundCanvas: CanvasController | null = null

  onAwake(): void {
    this.buildTimerHalf()
    this.buildRoundHalf()

    // One UpdateEvent for the round flash countdown.
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())

    print("[TableTurnTableLabelsUI] built")
  }

  // ─── Public API ──────────────────────────────────────────────────────────

  /** Show or hide the whole timer (mesh, label, pinch target). Hidden by default. */
  public setTimerVisible(visible: boolean): void {
    this.timerVisible = visible
    const root = this.timerRoot
    if (!root || isNull(root)) return
    // Iterate the CURRENT children on every call: the mesh child is owned by
    // another step and may be added or replaced after this module was built.
    const count = root.getChildrenCount()
    for (let i = 0; i < count; i++) {
      const child = root.getChild(i)
      if (child && !isNull(child)) child.enabled = visible
    }
    if (!visible) {
      // A hidden target never delivers its hover exit, so clear the highlight.
      this.timerHovered = false
      this.applyTimerStyle()
    }
  }

  /** Move TimerRingRoot to the seat's world pose (yaw only). Out-of-range seats are ignored. */
  public moveTimerToSeat(seat: number): void {
    const root = this.timerRoot
    if (!root || isNull(root)) return
    if (typeof seat !== "number" || isNaN(seat)) return
    const index = Math.floor(seat)
    if (index !== seat || index < 0 || index >= SEAT_TIMER_POSES.length) return
    const pose = SEAT_TIMER_POSES[index]
    const transform = root.getTransform()
    transform.setWorldPosition(pose.position)
    transform.setWorldRotation(quat.fromEulerAngles(0, pose.yawDeg * MathUtils.DegToRad, 0))
  }

  /** Text is whole seconds ("180"), or a word ("paused", "time"). Colour follows the state. */
  public setTimerDisplay(text: string, state: "normal" | "amber" | "red" | "paused"): void {
    this.timerValue = text === undefined || text === null ? "" : String(text)
    this.timerState = state === "amber" || state === "red" || state === "paused" ? state : "normal"
    this.applyTimerText()
    this.applyTimerStyle()
  }

  /** Label "Round <n>". Does not change the dim or bright state. */
  public setRound(n: number): void {
    this.roundNumber = typeof n === "number" && !isNaN(n) ? Math.floor(n) : this.roundNumber
    this.applyRoundText()
  }

  /** Label bright for durationSec, then back to dim. Restartable. <= 0 returns to dim now. */
  public flashRound(durationSec: number): void {
    this.flashRemaining = typeof durationSec === "number" && durationSec > 0 ? durationSec : 0
    this.applyRoundBrightness()
  }

  // ─── Build ───────────────────────────────────────────────────────────────

  private buildTimerHalf(): void {
    const root = this.resolveRoot(this.timerRingRoot, TIMER_ROOT_NAME)
    if (!root) {
      print("[TableTurnTableLabelsUI] root " + TIMER_ROOT_NAME + " not found")
      return
    }
    this.timerRoot = root

    try {
      // Label: one centred raw Text in front of the ring mesh (the mesh is the backing).
      const labelObject = this.adoptOrCreateChild(root, TIMER_LABEL_NAME)
      labelObject.getTransform().setLocalPosition(new vec3(0, 0, TIMER_LABEL_Z_LIFT))
      this.timerLabelObject = labelObject
      this.timerCanvas = this.ensureCanvas(labelObject, TIMER_HOLE_WIDTH, TIMER_HOLE_WIDTH)
      this.timerText = this.ensureText(labelObject, TIMER_HOLE_WIDTH, TIMER_HOLE_WIDTH)
      this.applyTimerText()
      this.applyTimerStyle()

      // Pinch target covering the ring.
      const targetObject = this.adoptOrCreateChild(root, TIMER_TARGET_NAME)
      let collider = targetObject.getComponent("Physics.ColliderComponent") as ColliderComponent | null
      if (!collider || isNull(collider)) {
        collider = targetObject.createComponent("Physics.ColliderComponent") as ColliderComponent
      }
      const box = Shape.createBoxShape()
      box.size = new vec3(TIMER_RING_SIZE, TIMER_RING_SIZE, TIMER_RING_DEPTH)
      collider.shape = box
      collider.fitVisual = false

      let interactable = targetObject.getComponent(Interactable.getTypeName()) as Interactable | null
      if (!interactable || isNull(interactable)) {
        interactable = targetObject.createComponent(Interactable.getTypeName()) as Interactable
      }
      interactable.onTriggerEnd.add(() => {
        this.onTimerPinchedEvent.invoke()
      })
      interactable.onHoverEnter.add(() => {
        this.timerHovered = true
        this.applyTimerStyle()
      })
      interactable.onHoverExit.add(() => {
        this.timerHovered = false
        this.applyTimerStyle()
      })
    } catch (e) {
      print("[TableTurnTableLabelsUI] timer build failed: " + e)
    }

    // Hidden by default (also when part of the build failed).
    this.setTimerVisible(false)
  }

  private buildRoundHalf(): void {
    const root = this.resolveRoot(this.roundDiscRoot, ROUND_ROOT_NAME)
    if (!root) {
      print("[TableTurnTableLabelsUI] root " + ROUND_ROOT_NAME + " not found")
      return
    }
    this.roundRoot = root

    try {
      const labelObject = this.adoptOrCreateChild(root, ROUND_LABEL_NAME)
      labelObject.getTransform().setLocalPosition(new vec3(0, 0, ROUND_LABEL_Z_LIFT))
      this.roundCanvas = this.ensureCanvas(labelObject, ROUND_LABEL_WIDTH, ROUND_LABEL_WIDTH)
      this.roundText = this.ensureText(labelObject, ROUND_LABEL_WIDTH, ROUND_LABEL_WIDTH)
      this.applyRoundText()
      this.applyRoundBrightness()
    } catch (e) {
      print("[TableTurnTableLabelsUI] round build failed: " + e)
    }
  }

  /** Root resolution order: @input, own SceneObject by name, recursive scene search. */
  private resolveRoot(fromInput: SceneObject | undefined, name: string): SceneObject | null {
    if (fromInput && !isNull(fromInput)) return fromInput
    const own = this.getSceneObject()
    if (own && !isNull(own) && own.name === name) return own
    const rootCount = global.scene.getRootObjectsCount()
    for (let i = 0; i < rootCount; i++) {
      const found = this.findByName(global.scene.getRootObject(i), name)
      if (found) return found
    }
    return null
  }

  private findByName(node: SceneObject, name: string): SceneObject | null {
    if (!node || isNull(node)) return null
    if (node.name === name) return node
    const count = node.getChildrenCount()
    for (let i = 0; i < count; i++) {
      const found = this.findByName(node.getChild(i), name)
      if (found) return found
    }
    return null
  }

  /** Direct child with this exact name, or a new one on the parent's layer. */
  private adoptOrCreateChild(parent: SceneObject, name: string): SceneObject {
    const count = parent.getChildrenCount()
    for (let i = 0; i < count; i++) {
      const child = parent.getChild(i)
      if (child && !isNull(child) && child.name === name) return child
    }
    return createChildSceneObjectWithParentLayer(name, parent)
  }

  /** Canvas on the label host (never on a root that holds a 3D mesh). Optional: text renders without it. */
  private ensureCanvas(host: SceneObject, width: number, height: number): CanvasController | null {
    try {
      const controller = new CanvasController(host)
      controller.ensure(new vec2(width, height))
      return controller
    } catch (e) {
      print("[TableTurnTableLabelsUI] canvas on " + host.name + " unavailable: " + e)
      return null
    }
  }

  /** Raw centred Text mirroring the helper's baseText (depth-tested, centred, overflow). */
  private ensureText(host: SceneObject, width: number, height: number): Text {
    let t = host.getComponent("Component.Text") as Text | null
    if (!t || isNull(t)) {
      t = host.createComponent("Component.Text") as Text
    }
    t.text = ""
    t.depthTest = true
    applyTextRole(t, "Headline1")
    t.horizontalAlignment = HorizontalAlignment.Center
    t.verticalAlignment = VerticalAlignment.Center
    t.horizontalOverflow = HorizontalOverflow.Overflow
    t.verticalOverflow = VerticalOverflow.Overflow
    t.layoutRect = Rect.create(-width / 2, width / 2, -height / 2, height / 2)
    t.textFill.color = WARM_WHITE
    return t
  }

  // ─── Apply ───────────────────────────────────────────────────────────────

  private applyTimerText(): void {
    const t = this.timerText
    if (!t || isNull(t)) return
    const value = this.timerValue
    const isDigits = /^[0-9]+$/.test(value)
    t.size = isDigits
      ? fitTextSize(Math.max(value.length, TIMER_DIGITS_MIN_CHARS), TIMER_HOLE_WIDTH, TIMER_DIGITS_MAX_EM_CM)
      : fitTextSize(Math.max(value.length, TIMER_WORDS_MIN_CHARS), TIMER_HOLE_WIDTH, TIMER_WORDS_MAX_EM_CM)
    t.text = value
  }

  private applyTimerStyle(): void {
    const t = this.timerText
    if (t && !isNull(t)) {
      const c = stateColor(this.timerState)
      // Hover highlight: full alpha (visible for the dimmed paused state) plus a small scale.
      t.textFill.color = new vec4(c.x, c.y, c.z, this.timerHovered ? 1 : c.w)
    }
    const labelObject = this.timerLabelObject
    if (labelObject && !isNull(labelObject)) {
      const s = this.timerHovered ? HOVER_SCALE : 1
      labelObject.getTransform().setLocalScale(new vec3(s, s, 1))
    }
  }

  private applyRoundText(): void {
    const t = this.roundText
    if (!t || isNull(t)) return
    const value = "Round " + this.roundNumber
    t.size = fitTextSize(Math.max(value.length, ROUND_MIN_CHARS), ROUND_LABEL_WIDTH, ROUND_MAX_EM_CM)
    t.text = value
  }

  private applyRoundBrightness(): void {
    const t = this.roundText
    if (!t || isNull(t)) return
    const alpha = this.flashRemaining > 0 ? ROUND_BRIGHT_ALPHA : ROUND_DIM_ALPHA
    t.textFill.color = new vec4(WARM_WHITE.x, WARM_WHITE.y, WARM_WHITE.z, alpha)
  }

  private onUpdate(): void {
    if (this.flashRemaining <= 0) return
    this.flashRemaining -= getDeltaTime()
    if (this.flashRemaining <= 0) {
      this.flashRemaining = 0
      this.applyRoundBrightness()
    }
  }
}
