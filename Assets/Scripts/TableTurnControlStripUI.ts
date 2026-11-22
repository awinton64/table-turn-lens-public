// TableTurnControlStripUI.ts
//
// Passive view for the in-game control strip: Undo, -1, +1, Next turn and the
// "now" chip. It renders what is pushed and reports intent; it holds no game
// state. One FlexLayout row sits on ControlStripRoot itself so the four buttons
// and the chip are DIRECT children of the root (tests target them by name).
//
// The row wraps into two lines on a 22 x 12.5 cm block (same controls, same sizes):
//   top:    Undo 5 + -1 5 + +1 8, two 1.5 cm gaps = 21 cm
//   bottom: Next turn 10 + now chip 10, one 1.5 cm gap = 21.5 cm
// 6 cm rows plus a 0.5 cm row gap. The compact block lets the strip sit between the round
// disc and Cal's tag without covering either, from the eye and in the demo camera view.
// Hidden by default: the root is disabled at the end of onAwake.

import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {FlexAlignContent, FlexWrap} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexTypes"
import {createChildSceneObjectWithParentLayer} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import {
  Button,
  DYNAMIC_TEXT_Z_OFFSET,
  ElementContent,
  FlexAlign,
  FlexDirection,
  FlexItem,
  FlexJustify,
  FlexLayout,
  RoundedRectangle,
  UI_THEME,
  addButtonLabel,
  applyTextRole,
  fitElementCollider,
  liftInZ,
  makeCardRect
} from "./UIKitHelpers"

export type NowChipState = "normal" | "amber" | "red" | "paused"

const CLASS_TAG = "[TableTurnControlStripUI]"
const ROOT_NAME = "ControlStripRoot"

// Shared colours (doctrine). Additive display: light only.
const WARM_WHITE = new vec4(1.0, 0.96, 0.88, 1)
const AMBER = new vec4(1.0, 0.69, 0.2, 1)
const CORAL_RED = new vec4(1.0, 0.36, 0.3, 1)
const PAUSED = new vec4(1.0, 0.96, 0.88, 0.6)
const PLATE_FILL = new vec4(1.0, 0.93, 0.8, 0.16)
const PLATE_BORDER = new vec4(1.0, 0.93, 0.8, 0.6)
// Button labels: the theme's 0.8 grey reads dim on the additive display, so the labels
// use warm white through ElementContent's colour override (state alpha still applies).
const LABEL_COLOUR = WARM_WHITE

// Surface extents, cm.
const STRIP_W = 22
const STRIP_H = 12.5
const COLUMN_GAP = 1.5
const ROW_GAP = 0.5
const CHIP_W = 10
const CHIP_H = 3
const CHIP_TEXT_W = 9 // chip width minus 1 cm (doctrine fit rule)

// Text sizes are em-square font numbers (cm = size / 43.886), advance is about
// 0.55 em per character.
//   Chip: "now: Cal paused" is 15 chars; 15 * 0.55 * (42 / 43.886) = 7.9 cm <= 9 cm.
//   Undo: 4 chars at 28 = 1.4 cm on a 5 cm face.
//   -1 / +1: 2 chars at 39 = 1.0 cm; both use the same size so the pair matches.
//   Next turn: 9 chars at 32 = 3.6 cm, plus a 1.1 cm icon, on a 10 cm face.
const CHIP_TEXT_SIZE = 42
const UNDO_TEXT_SIZE = 28
const SCORE_TEXT_SIZE = 39
const NEXT_TEXT_SIZE = 32
const NEXT_ICON_CM = 1.1

@component
export class TableTurnControlStripUI extends BaseScriptComponent {
  @input
  @allowUndefined
  @hint("ControlStripRoot. Optional: falls back to this object, then a scene name search.")
  controlStripRoot: SceneObject

  private readonly onUndoEvent = new Event<void>()
  public readonly onUndo: PublicApi<void> = this.onUndoEvent.publicApi()

  private readonly onMinusOneEvent = new Event<void>()
  public readonly onMinusOne: PublicApi<void> = this.onMinusOneEvent.publicApi()

  private readonly onPlusOneEvent = new Event<void>()
  public readonly onPlusOne: PublicApi<void> = this.onPlusOneEvent.publicApi()

  private readonly onNextTurnEvent = new Event<void>()
  public readonly onNextTurn: PublicApi<void> = this.onNextTurnEvent.publicApi()

  private root: SceneObject | null = null
  private rowLayout: FlexLayout | null = null
  private chipText: Text | null = null
  private chipPlate: RoundedRectangle | null = null
  private built: boolean = false
  private warnedNotBuilt: boolean = false

  // Last pushed chip state, kept so a push is never lost.
  private chipName: string = ""
  private chipValue: string = ""
  private chipState: NowChipState = "normal"

  onAwake(): void {
    const root = this.resolveRoot()
    if (!root) {
      print(`${CLASS_TAG} root ${ROOT_NAME} not found`)
      return
    }
    this.root = root

    try {
      this.build(root)
      this.built = true
    } catch (e) {
      print(`${CLASS_TAG} build failed: ${e}`)
    }

    // Hidden by default, whether or not the build succeeded.
    root.enabled = false
    print(`${CLASS_TAG} built`)
  }

  // ─── Public API ──────────────────────────────────────────────────────

  public showControlStrip(): void {
    if (!this.ready()) return
    this.root!.enabled = true
    // The row was built while hidden: ask for a layout pass now it is visible.
    if (this.rowLayout && !isNull(this.rowLayout)) this.rowLayout.markDirty()
  }

  public hideControlStrip(): void {
    if (!this.ready()) return
    this.root!.enabled = false
  }

  public setNowChip(name: string, text: string, state: "normal" | "amber" | "red" | "paused"): void {
    this.chipName = name ?? ""
    this.chipValue = text ?? ""
    this.chipState = state
    if (!this.ready()) return
    this.applyChip()
  }

  // ─── Build ───────────────────────────────────────────────────────────

  private build(root: SceneObject): void {
    // Canvas on the root: hierarchy order is draw order for the chip plate and its text.
    try {
      new CanvasController(root).ensure(new vec2(STRIP_W, STRIP_H))
    } catch (e) {
      print(`${CLASS_TAG} canvas not created: ${e}`)
    }

    // FlexLayout Row on the root itself, configured like helper makeFlex.
    let flex = root.getComponent(FlexLayout.getTypeName()) as FlexLayout | null
    if (!flex || isNull(flex)) {
      flex = root.createComponent(FlexLayout.getTypeName()) as FlexLayout
    }
    flex.autoDiscoverItemsOnStart = false // REQUIRED before addItems
    flex.direction = FlexDirection.Row
    flex.width = STRIP_W
    flex.height = STRIP_H
    flex.columnGap = COLUMN_GAP
    flex.rowGap = ROW_GAP
    flex.wrap = FlexWrap.Wrap // Next turn and the chip break onto the second line
    flex.alignContent = FlexAlignContent.Center
    flex.paddingTop = 0
    flex.paddingBottom = 0
    flex.paddingLeft = 0
    flex.paddingRight = 0
    flex.justifyContent = FlexJustify.Center
    flex.alignItems = FlexAlign.Center // 5 cm buttons stay 5 cm tall in the 6 cm row
    this.rowLayout = flex

    // Left to right. Registration order is layout order.
    this.buildButton(root, flex, "BtnUndo", "Undo", 5, 5, "Secondary", UNDO_TEXT_SIZE, 0.3, () =>
      this.onUndoEvent.invoke()
    )
    this.buildButton(root, flex, "BtnMinusOne", "-1", 5, 5, "Secondary", SCORE_TEXT_SIZE, 0.3, () =>
      this.onMinusOneEvent.invoke()
    )
    this.buildButton(root, flex, "BtnPlusOne", "+1", 8, 6, "Secondary", SCORE_TEXT_SIZE, 0.3, () =>
      this.onPlusOneEvent.invoke()
    )

    let nextIcon: Texture | undefined = undefined
    try {
      nextIcon = requireAsset("../Icons/skip_next.png") as Texture
    } catch (e) {
      nextIcon = undefined
      print(`${CLASS_TAG} skip_next icon unavailable, Next turn is text only`)
    }
    this.buildButton(
      root,
      flex,
      "BtnNextTurn",
      "Next turn",
      10,
      6,
      "Primary",
      NEXT_TEXT_SIZE,
      0.4,
      () => this.onNextTurnEvent.invoke(),
      nextIcon
    )

    this.buildNowChip(root, flex)
    this.applyChip()
  }

  /**
   * One UIKit Button as a direct child of the root, adopt-or-create by name.
   * Mirrors helper addButton step for step (variant, size, collider, companion
   * label, FlexItem, addItems, onTriggerUp); the only differences are the
   * exact object name and the explicit label size.
   */
  private buildButton(
    root: SceneObject,
    flex: FlexLayout,
    name: string,
    label: string,
    w: number,
    h: number,
    style: string,
    textSize: number,
    padX: number,
    onClick: () => void,
    leadingIcon?: Texture
  ): void {
    const so = this.adoptOrCreate(root, name)

    const btn = so.createComponent(Button.getTypeName()) as Button
    // Pre-init variant: must precede size and every init-dependent write.
    btn.setVariant({theme: UI_THEME, shape: "Rectangle", style: style})
    btn.size = new vec3(w, h, 1)
    fitElementCollider(btn, w, h)
    btn.onInitialized.add(() => {
      btn.size = new vec3(w, h, 1)
      fitElementCollider(btn, w, h)
      // Pinch only (brief). UIKit turns poke on by default; the strip appears where the hand that
      // just pinched Start game still is, and a fingertip leaving through it poked -1.
      // 3 = TargetingMode.Direct | TargetingMode.Indirect (no Poke).
      btn.interactable.targetingMode = 3
    })

    // Companion label on the button's own SceneObject.
    const content: ElementContent = addButtonLabel(so, label, "Button", {
      align: "center",
      padX: padX,
      leadingIcon: leadingIcon,
      iconSizeCM: leadingIcon ? NEXT_ICON_CM : undefined
    })
    // Brief-fixed extents at 47 cm: explicit fitted size (see the table above).
    content.textSize = textSize
    content.textColorOverride = LABEL_COLOUR
    content.useTextColorOverride = true

    const item = so.createComponent(FlexItem.getTypeName()) as FlexItem
    item.overrideWidth = w
    item.overrideHeight = h
    item.flexGrow = 0
    item.flexShrink = 0
    flex.addItems([item])

    btn.onTriggerUp.add(() => onClick())
  }

  /**
   * NowChip: a 10 x 3 cm cell. The cell is a bare wrapper (both overrides
   * declared, grow 0, shrink 0, so its scale stays 1). The pill plate is its
   * first child at the cell plane; the live Text is its second child, lifted
   * +Z once.
   */
  private buildNowChip(root: SceneObject, flex: FlexLayout): void {
    const cell = this.adoptOrCreate(root, "NowChip")

    const plateObject = createChildSceneObjectWithParentLayer("NowChipPlate", cell)
    const plate = makeCardRect(plateObject, CHIP_W, CHIP_H, {
      cornerRadius: CHIP_H / 2,
      color: PLATE_FILL,
      border: true,
      gradient: false
    })
    // RoundedRectangle defaults to blend mode Disabled, which ignores alpha and renders the
    // faint fill fully opaque. 1 = RoundedRectBlendMode.Normal.
    plate.blendMode = 1
    plate.borderSize = 0.12
    plate.borderColor = PLATE_BORDER
    this.chipPlate = plate

    const textObject = createChildSceneObjectWithParentLayer("NowChipText", cell)
    liftInZ(textObject, DYNAMIC_TEXT_Z_OFFSET)
    const t = textObject.createComponent("Component.Text") as Text
    t.text = "now:"
    t.depthTest = true
    applyTextRole(t, "Body")
    t.size = CHIP_TEXT_SIZE // fitted to the 9 cm text width
    t.horizontalAlignment = HorizontalAlignment.Center
    t.verticalAlignment = VerticalAlignment.Center
    t.horizontalOverflow = HorizontalOverflow.Overflow
    t.verticalOverflow = VerticalOverflow.Overflow
    t.textFill.color = WARM_WHITE
    this.chipText = t

    const item = cell.createComponent(FlexItem.getTypeName()) as FlexItem
    item.overrideWidth = CHIP_W
    item.overrideHeight = CHIP_H
    item.flexGrow = 0
    item.flexShrink = 0
    flex.addItems([item])
  }

  private applyChip(): void {
    const colour = this.colourFor(this.chipState)
    if (this.chipText && !isNull(this.chipText)) {
      const parts: string[] = ["now:"]
      if (this.chipName.length > 0) parts.push(this.chipName)
      if (this.chipValue.length > 0) parts.push(this.chipValue)
      this.chipText.text = parts.join(" ")
      this.chipText.textFill.color = colour
    }
    if (this.chipPlate && !isNull(this.chipPlate)) {
      // Warning states tint the pill outline too; normal and paused keep the soft outline.
      const warn = this.chipState === "amber" || this.chipState === "red"
      this.chipPlate.borderColor = warn ? colour : PLATE_BORDER
    }
  }

  private colourFor(state: NowChipState): vec4 {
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

  // ─── Helpers ─────────────────────────────────────────────────────────

  private ready(): boolean {
    if (this.built && this.root && !isNull(this.root)) return true
    if (!this.warnedNotBuilt) {
      this.warnedNotBuilt = true
      print(`${CLASS_TAG} not built, call ignored`)
    }
    return false
  }

  /** Use the root's existing direct child with this name, else create it (parent layer inherited). */
  private adoptOrCreate(root: SceneObject, name: string): SceneObject {
    const count = root.getChildrenCount()
    for (let i = 0; i < count; i++) {
      const child = root.getChild(i)
      if (child.name === name) return child
    }
    return createChildSceneObjectWithParentLayer(name, root)
  }

  /** Input, then this object if it is the root, then a recursive scene search. Fail closed. */
  private resolveRoot(): SceneObject | null {
    if (this.controlStripRoot && !isNull(this.controlStripRoot)) return this.controlStripRoot
    const self = this.getSceneObject()
    if (self.name === ROOT_NAME) return self
    const rootCount = global.scene.getRootObjectsCount()
    for (let i = 0; i < rootCount; i++) {
      const found = this.findByName(global.scene.getRootObject(i), ROOT_NAME)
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
}
