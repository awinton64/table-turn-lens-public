// TableTurnSeatTagsUI.ts
// Passive view for the four seat score tags (SeatTagMe / SeatTagAva / SeatTagBen / SeatTagCal).
// Renders what is pushed (score, active, selected) and reports pinch intent. Holds no domain state.
//
// Per tag, under the scene-authored root (never moved, rotated or scaled here):
//   <root>            Canvas (tag size) + box collider + IK Interactable (the pinch target)
//     Plate           RoundedRectangle at the full tag size (faint warm fill, outline)
//     Content         one +Z lift for the whole content layer
//       Column        flex column, two rows
//         DynamicText name label (raw Text, static string, colour/alpha driven)
//         Item        fixed-size flex cell wrapper (scale stays 1)
//           ScoreText raw Text; popScore scales ONLY this object, never the flex cell

import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import {
  applyTextRole,
  contentHost,
  dynamicText,
  DYNAMIC_TEXT_Z_OFFSET,
  FlexAlign,
  flexChild,
  flexColumn,
  FlexJustify,
  makeCardRect,
  RoundedRectangle
} from "./UIKitHelpers"

const WARM_WHITE = new vec4(1.0, 0.96, 0.88, 1)
const PALE_CYAN = new vec4(0.6, 0.95, 1.0, 1)
// Plate fill and outline. Inactive tags scale these by the dim opacity; the active tag
// gets its own brighter, thicker outline so it stays the most prominent tag.
const PLATE_FILL = new vec4(1.0, 0.93, 0.8, 0.16)
const PLATE_BORDER = new vec4(1.0, 0.93, 0.8, 0.6)
const ACTIVE_BORDER_ALPHA = 0.95

const DEFAULT_DIM_OPACITY = 0.65
const SEAT_COUNT = 4
const EM_PER_CM = 43.886

const BORDER_SIZE_CM = 0.12
const BORDER_SIZE_ACTIVE_CM = 0.18
const BORDER_SIZE_SELECTED_CM = 0.25 // keep the thickest: tests compare selected against unselected

const POP_DURATION_SEC = 0.25
const POP_PEAK_SCALE = 1.3

const ROOT_NAMES = ["SeatTagMe", "SeatTagAva", "SeatTagBen", "SeatTagCal"]
const SEAT_LABELS = ["Me", "Ava", "Ben", "Cal"]
const TAG_WIDTHS_CM = [14, 14, 18, 14]
const TAG_HEIGHTS_CM = [7, 7, 9, 7]

@component
export class TableTurnSeatTagsUI extends BaseScriptComponent {
  @input
  @allowUndefined
  @hint("Scene root of the 'Me' seat tag. Falls back to a scene search for SeatTagMe.")
  seatTagMe: SceneObject

  @input
  @allowUndefined
  @hint("Scene root of the 'Ava' seat tag. Falls back to a scene search for SeatTagAva.")
  seatTagAva: SceneObject

  @input
  @allowUndefined
  @hint("Scene root of the 'Ben' seat tag. Falls back to a scene search for SeatTagBen.")
  seatTagBen: SceneObject

  @input
  @allowUndefined
  @hint("Scene root of the 'Cal' seat tag. Falls back to a scene search for SeatTagCal.")
  seatTagCal: SceneObject

  @input
  @hint("Brightness of a tag whose seat is not the active one (1 = full).")
  @widget(new SliderWidget(0, 1, 0.05))
  dimOpacity: number = 0.65

  @input
  @hint("Outline colour of the selected seat tag. Keep it light: the display is additive.")
  @widget(new ColorWidget())
  selectedOutlineColor: vec4 = new vec4(0.6, 0.95, 1.0, 1)

  private readonly onSeatTagPinchedEvent = new Event<number>()
  public readonly onSeatTagPinched: PublicApi<number> = this.onSeatTagPinchedEvent.publicApi()

  // Per-seat view state (what was last pushed), rendered by applyVisual(seat).
  private scores: number[] = [0, 0, 0, 0]
  private active: boolean[] = [false, false, false, false]
  private selected: boolean[] = [false, false, false, false]
  private hovered: boolean[] = [false, false, false, false]

  // Per-seat built handles; null when that seat's root was missing or its build failed.
  private plates: (RoundedRectangle | null)[] = [null, null, null, null]
  private nameTexts: (Text | null)[] = [null, null, null, null]
  private scoreTexts: (Text | null)[] = [null, null, null, null]
  private scoreObjects: (SceneObject | null)[] = [null, null, null, null]
  private warned: boolean[] = [false, false, false, false]

  // Remaining pop time per seat, in seconds; <= 0 means idle.
  private popRemaining: number[] = [0, 0, 0, 0]

  onAwake(): void {
    const inputs = [this.seatTagMe, this.seatTagAva, this.seatTagBen, this.seatTagCal]
    for (let seat = 0; seat < SEAT_COUNT; seat++) {
      const root = this.resolveRoot(inputs[seat], ROOT_NAMES[seat])
      if (!root) {
        print("[TableTurnSeatTagsUI] root " + ROOT_NAMES[seat] + " not found")
        continue
      }
      try {
        this.buildTag(seat, root)
      } catch (e) {
        this.plates[seat] = null
        this.nameTexts[seat] = null
        this.scoreTexts[seat] = null
        this.scoreObjects[seat] = null
        print("[TableTurnSeatTagsUI] build failed for " + ROOT_NAMES[seat] + ": " + e)
        continue
      }
      this.applyVisual(seat)
    }

    this.createEvent("UpdateEvent").bind(() => this.updatePops())

    print("[TableTurnSeatTagsUI] built")
  }

  // ---- Public API ----

  public setScore(seat: number, value: number): void {
    if (!this.isSeat(seat)) return
    this.scores[seat] = Math.round(value)
    if (!this.isBuilt(seat)) return
    this.applyVisual(seat)
  }

  public setTagState(seat: number, active: boolean, selected: boolean): void {
    if (!this.isSeat(seat)) return
    this.active[seat] = !!active
    this.selected[seat] = !!selected
    if (!this.isBuilt(seat)) return
    this.applyVisual(seat)
  }

  public popScore(seat: number): void {
    if (!this.isSeat(seat)) return
    if (!this.isBuilt(seat)) return
    this.popRemaining[seat] = POP_DURATION_SEC
  }

  // ---- Build ----

  private buildTag(seat: number, root: SceneObject): void {
    const w = TAG_WIDTHS_CM[seat]
    const h = TAG_HEIGHTS_CM[seat]

    // Canvas on the surface that stacks plate + content (hierarchy order is draw order).
    new CanvasController(root).ensure(new vec2(w, h))

    // Backing first, so it draws behind the content layer.
    const plateObject = createChildSceneObjectWithParentLayer("Plate", root)
    const plate = makeCardRect(plateObject, w, h, {
      cornerRadius: h * 0.14,
      color: PLATE_FILL,
      border: true
    })
    // RoundedRectangle defaults to blend mode Disabled, which ignores alpha and renders the
    // faint fill fully opaque. 1 = RoundedRectBlendMode.Normal.
    plate.blendMode = 1
    plate.borderSize = BORDER_SIZE_CM
    plate.borderColor = PLATE_BORDER
    // Re-assert pushed state once the visual has built its material.
    plate.onInitialized.add(() => this.applyVisual(seat))

    // Content layer: one +Z lift for everything in front of the plate.
    const content = contentHost(root, "Content")
    const nameRowH = h * 0.3
    const scoreRowH = h * 0.55
    const innerW = w - 1
    const column = flexColumn(content, w, h, {
      justify: FlexJustify.Center,
      align: FlexAlign.Center
    })

    // Name label: raw Text flex cell (colour/alpha driven by tag state). Em is about h / 4.
    const nameText = dynamicText(column, SEAT_LABELS[seat], "Caption", innerW, nameRowH, WARM_WHITE)
    nameText.size = (h / 4) * EM_PER_CM

    // Score: fixed-size wrapper cell, raw Text on a child so the pop never fights the layout.
    let scoreObject: SceneObject | null = null
    let scoreText: Text | null = null
    flexChild(column, {w: innerW, h: scoreRowH}, (cell: SceneObject) => {
      const so = createChildSceneObjectWithParentLayer("ScoreText", cell)
      so.getTransform().setLocalPosition(new vec3(0, 0, DYNAMIC_TEXT_Z_OFFSET))
      const t = so.createComponent("Component.Text") as Text
      t.text = "0"
      t.depthTest = true
      applyTextRole(t, "Title1")
      // Em is about h / 2. "999" needs about 3 * 0.55 * (h / 2) cm, well inside w - 1.
      t.size = (h / 2) * EM_PER_CM
      t.horizontalAlignment = HorizontalAlignment.Center
      t.verticalAlignment = VerticalAlignment.Center
      t.horizontalOverflow = HorizontalOverflow.Overflow
      t.verticalOverflow = VerticalOverflow.Overflow
      t.layoutRect = Rect.create(-innerW / 2, innerW / 2, -scoreRowH / 2, scoreRowH / 2)
      t.textFill.color = WARM_WHITE
      scoreObject = so
      scoreText = t
    })

    this.inheritLayer(root, root.layer)

    // Pinch target: collider + Interactable on the root itself.
    let collider = root.getComponent("Physics.ColliderComponent") as ColliderComponent | null
    if (!collider) {
      collider = root.createComponent("Physics.ColliderComponent") as ColliderComponent
    }
    const box = Shape.createBoxShape()
    box.size = new vec3(w, h, 1)
    collider.shape = box
    collider.fitVisual = false

    let interactable = root.getComponent(Interactable.getTypeName()) as Interactable | null
    if (!interactable) {
      interactable = root.createComponent(Interactable.getTypeName()) as Interactable
    }
    interactable.onTriggerEnd.add(() => this.onSeatTagPinchedEvent.invoke(seat))
    interactable.onHoverEnter.add(() => {
      this.hovered[seat] = true
      this.applyVisual(seat)
    })
    interactable.onHoverExit.add(() => {
      this.hovered[seat] = false
      this.applyVisual(seat)
    })

    this.plates[seat] = plate
    this.nameTexts[seat] = nameText
    this.scoreTexts[seat] = scoreText
    this.scoreObjects[seat] = scoreObject
  }

  // ---- Render ----

  /** Render one seat's pushed state: score text, brightness, outline. */
  private applyVisual(seat: number): void {
    const plate = this.plates[seat]
    const nameText = this.nameTexts[seat]
    const scoreText = this.scoreTexts[seat]
    if (!plate || !nameText || !scoreText) return
    if (isNull(plate) || isNull(nameText) || isNull(scoreText)) return

    const brightness = this.active[seat] ? 1 : this.resolveDimOpacity()
    const isSelected = this.selected[seat]
    const isHovered = this.hovered[seat]

    scoreText.text = this.scores[seat].toFixed(0)

    const textColor = new vec4(WARM_WHITE.x, WARM_WHITE.y, WARM_WHITE.z, WARM_WHITE.w * brightness)
    nameText.textFill.color = textColor
    scoreText.textFill.color = textColor

    plate.backgroundColor = new vec4(PLATE_FILL.x, PLATE_FILL.y, PLATE_FILL.z, PLATE_FILL.w * brightness)

    const isActive = this.active[seat]
    const outline = isSelected ? this.resolveSelectedColor() : PLATE_BORDER
    // Selected stays bright even on a dim tag; the active tag gets a near-full outline;
    // hover lifts the outline to full alpha.
    let outlineAlpha = isSelected ? outline.w : isActive ? ACTIVE_BORDER_ALPHA : outline.w * brightness
    if (isHovered) outlineAlpha = 1
    plate.borderColor = new vec4(outline.x, outline.y, outline.z, outlineAlpha)
    plate.borderSize = isSelected ? BORDER_SIZE_SELECTED_CM : isActive ? BORDER_SIZE_ACTIVE_CM : BORDER_SIZE_CM
  }

  private updatePops(): void {
    const dt = getDeltaTime()
    for (let seat = 0; seat < SEAT_COUNT; seat++) {
      if (this.popRemaining[seat] <= 0) continue
      const so = this.scoreObjects[seat]
      if (!so || isNull(so)) {
        this.popRemaining[seat] = 0
        continue
      }
      this.popRemaining[seat] -= dt
      let scale = 1
      if (this.popRemaining[seat] > 0) {
        const progress = 1 - this.popRemaining[seat] / POP_DURATION_SEC
        scale = 1 + (POP_PEAK_SCALE - 1) * Math.sin(Math.PI * progress)
      } else {
        this.popRemaining[seat] = 0
      }
      so.getTransform().setLocalScale(new vec3(scale, scale, 1))
    }
  }

  // ---- Helpers ----

  private isSeat(seat: number): boolean {
    return seat === 0 || seat === 1 || seat === 2 || seat === 3
  }

  private isBuilt(seat: number): boolean {
    if (this.plates[seat]) return true
    if (!this.warned[seat]) {
      this.warned[seat] = true
      print("[TableTurnSeatTagsUI] seat " + seat + " tag not built; ignoring updates")
    }
    return false
  }

  private resolveDimOpacity(): number {
    const v = this.dimOpacity
    if (!(v > 0)) return DEFAULT_DIM_OPACITY
    return v > 1 ? 1 : v
  }

  private resolveSelectedColor(): vec4 {
    const c = this.selectedOutlineColor
    if (!c || (c.x === 0 && c.y === 0 && c.z === 0 && c.w === 0)) return PALE_CYAN
    return c
  }

  private resolveRoot(fromInput: SceneObject, name: string): SceneObject | null {
    if (fromInput && !isNull(fromInput)) return fromInput
    const own = this.getSceneObject()
    if (own.name === name) return own
    const count = global.scene.getRootObjectsCount()
    for (let i = 0; i < count; i++) {
      const found = this.findByName(global.scene.getRootObject(i), name)
      if (found) return found
    }
    return null
  }

  private findByName(node: SceneObject, name: string): SceneObject | null {
    if (node.name === name) return node
    const count = node.getChildrenCount()
    for (let i = 0; i < count; i++) {
      const found = this.findByName(node.getChild(i), name)
      if (found) return found
    }
    return null
  }

  /** Helper-created children do not copy the parent layer; make the whole tag subtree match its root. */
  private inheritLayer(node: SceneObject, layer: LayerSet): void {
    const count = node.getChildrenCount()
    for (let i = 0; i < count; i++) {
      const child = node.getChild(i)
      child.layer = layer
      this.inheritLayer(child, layer)
    }
  }
}
