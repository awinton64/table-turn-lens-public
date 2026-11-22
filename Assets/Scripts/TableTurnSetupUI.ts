// TableTurnSetupUI.ts
// Passive view for the Table Turn setup panel (SetupPanelRoot, 24 x 14 cm, viewed from ~47 cm).
// Renders what is pushed (turn length) and reports intent (slider change, Start game).
// Holds no domain state beyond the value it is currently displaying.
//
// Vertical budget (cm), column on the root, total 14.0:
//   padding top 0.75 | title 2.0 | gap 0.5 | turn-length row 2.0 | gap 0.5 |
//   slider 2.0 | gap 0.5 | button 5.0 | padding bottom 0.75
// Horizontal budget: widest child is the 20 cm slider/row inside 24 cm (2 cm side margins).

import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
import {Slider} from "UIKit.lspkg/Scripts/Components/Slider/Slider"
import {CanvasController} from "UIKit.lspkg/Scripts/Utility/CanvasController"
import {createChildSceneObjectWithParentLayer, reappendChild} from "UIKit.lspkg/Scripts/Utility/SceneUtilities"
import {
  Button,
  FlexAlign,
  FlexDirection,
  FlexItem,
  FlexJustify,
  FlexLayout,
  UI_THEME,
  addButtonLabel,
  addRowText,
  dynamicText,
  fitElementCollider,
  flexRow,
  makeCardRect
} from "./UIKitHelpers"

const TAG = "[TableTurnSetupUI]"
const ROOT_NAME = "SetupPanelRoot"
const SLIDER_NAME = "TurnLengthSlider"
const BUTTON_NAME = "BtnStartGame"

// Shared palette (additive display: light only).
const PALE_GOLD = new vec4(1.0, 0.88, 0.55, 1)
const WARM_WHITE = new vec4(1.0, 0.96, 0.88, 1)
const PLATE_FILL = new vec4(1.0, 0.93, 0.8, 0.1)
const PLATE_BORDER = new vec4(1.0, 0.93, 0.8, 0.45)

// Surface extents (cm).
const PANEL_W = 24
const PANEL_H = 14
const PAD_Y = 0.75
const ROW_GAP = 0.5
const TITLE_W = 20
const TITLE_H = 2
const ROW_W = 20
const ROW_H = 2
const LABEL_W = 11
const READOUT_W = 4
const ROW_COL_GAP = 0.8
const SLIDER_W = 20
const SLIDER_H = 2
const BUTTON_W = 14
const BUTTON_H = 5

// One +Z lift for the whole content layer above the flat backing plate.
const CONTENT_Z = 0.3

// Turn length domain: 30..180 s in 15 s steps = 11 slider positions.
const MIN_SEC = 30
const MAX_SEC = 180
const STEP_SEC = 15
const DEFAULT_SEC = 60
// Slider.numberOfSegments counts POSITIONS (snapToSegment uses 1 / (n - 1) as the step).
const SLIDER_POSITIONS = (MAX_SEC - MIN_SEC) / STEP_SEC + 1
const SLIDER_INTERVALS = SLIDER_POSITIONS - 1

@component
export class TableTurnSetupUI extends BaseScriptComponent {
  @input
  @allowUndefined
  @hint("Optional. The SetupPanelRoot host. Falls back to this object, then a name search.")
  setupPanelRoot: SceneObject

  private readonly onTurnLengthChangedEvent = new Event<number>()
  public readonly onTurnLengthChanged: PublicApi<number> = this.onTurnLengthChangedEvent.publicApi()

  private readonly onStartGameEvent = new Event<void>()
  public readonly onStartGame: PublicApi<void> = this.onStartGameEvent.publicApi()

  private root: SceneObject | null = null
  private slider: Slider | null = null
  private readout: Text | null = null
  private turnLengthSec: number = DEFAULT_SEC
  private suppressSliderEmit: boolean = false
  private built: boolean = false
  private warnedNotBuilt: boolean = false

  onAwake(): void {
    const root = this.resolveRoot()
    if (!root) {
      print(`${TAG} root ${ROOT_NAME} not found`)
      return
    }
    this.root = root

    try {
      this.build(root)
      this.built = true
    } catch (e) {
      print(`${TAG} build failed: ${e}`)
      return
    }
    print(`${TAG} built`)
  }

  // ─── Public API ────────────────────────────────────────────────────────

  public showSetupPanel(): void {
    const root = this.root
    if (!this.ready() || !root) return
    root.enabled = true
  }

  public hideSetupPanel(): void {
    const root = this.root
    if (!this.ready() || !root) return
    root.enabled = false
  }

  /** Clamp 30..180, snap to 15; moves the slider and readout without emitting onTurnLengthChanged. */
  public setTurnLength(seconds: number): void {
    if (!(seconds === seconds) || seconds === undefined || seconds === null) return
    this.turnLengthSec = this.snapSeconds(seconds)
    if (!this.ready()) return
    this.renderReadout()
    this.applyToSlider()
  }

  public getTurnLength(): number {
    return this.turnLengthSec
  }

  // ─── Build ─────────────────────────────────────────────────────────────

  private build(root: SceneObject): void {
    // Adopt scene-authored interactable hosts before anything else is appended.
    const adoptedSlider = this.findDirectChild(root, SLIDER_NAME)
    const adoptedButton = this.findDirectChild(root, BUTTON_NAME)

    // Canvas on the host that carries backing + content: hierarchy order is draw order.
    new CanvasController(root).ensure(new vec2(PANEL_W, PANEL_H))

    // Backing plate first (drawn first), at the host plane.
    const backing = createChildSceneObjectWithParentLayer("SetupBacking", root)
    const plate = makeCardRect(backing, PANEL_W, PANEL_H, {color: PLATE_FILL, border: true})
    // RoundedRectangle defaults to blend mode Disabled, which ignores alpha and renders the
    // faint fill fully opaque. 1 = RoundedRectBlendMode.Normal.
    plate.blendMode = 1
    plate.borderSize = 0.1
    plate.borderColor = PLATE_BORDER

    // Column layout on the root itself so the slider and button are direct children.
    let column = root.getComponent(FlexLayout.getTypeName()) as FlexLayout | null
    if (!column) column = root.createComponent(FlexLayout.getTypeName()) as FlexLayout
    column.autoDiscoverItemsOnStart = false // REQUIRED before addItems
    column.direction = FlexDirection.Column
    column.width = PANEL_W
    column.height = PANEL_H
    column.rowGap = ROW_GAP
    column.paddingTop = PAD_Y
    column.paddingBottom = PAD_Y
    column.paddingLeft = 0
    column.paddingRight = 0
    column.justifyContent = FlexJustify.Center
    column.alignItems = FlexAlign.Center

    // Icons: only here, text-only fallback on failure.
    let timerIcon: Texture | undefined = undefined
    try {
      timerIcon = requireAsset("../Icons/timer.png") as Texture
    } catch (e) {
      print(`${TAG} icon timer unavailable, text only`)
    }
    let playIcon: Texture | undefined = undefined
    try {
      playIcon = requireAsset("../Icons/play_arrow.png") as Texture
    } catch (e) {
      print(`${TAG} icon play_arrow unavailable, text only`)
    }

    // 1. Title (raw Text so it can carry PALE_GOLD).
    const title = dynamicText(root, "Table Turn", "Headline2", TITLE_W, TITLE_H, PALE_GOLD)
    const titleObject = title.getSceneObject()
    titleObject.name = "SetupTitle"
    this.setContentZ(titleObject)

    // 2. Turn length row: icon + static label, live readout.
    const row = flexRow(root, ROW_W, ROW_H, {
      gap: ROW_COL_GAP,
      justify: FlexJustify.Center,
      align: FlexAlign.Center
    })
    row.name = "TurnLengthRow"
    this.setContentZ(row)
    addRowText(row, "Turn length", "Body", LABEL_W, ROW_H, "right", timerIcon)
    const readout = dynamicText(row, this.formatSeconds(this.turnLengthSec), "Callout", READOUT_W, ROW_H, WARM_WHITE)
    readout.horizontalAlignment = HorizontalAlignment.Left
    readout.getSceneObject().name = "TurnLengthReadout"
    this.readout = readout

    // 3. Slider.
    const sliderObject = this.adoptOrCreate(root, SLIDER_NAME, adoptedSlider)
    this.setContentZ(sliderObject)
    this.buildSlider(sliderObject, column)

    // 4. Start game button.
    const buttonObject = this.adoptOrCreate(root, BUTTON_NAME, adoptedButton)
    this.setContentZ(buttonObject)
    this.buildStartButton(buttonObject, column, playIcon)

    column.markDirty()
  }

  private buildSlider(sliderObject: SceneObject, column: FlexLayout): void {
    let slider = sliderObject.getComponent(Slider.getTypeName()) as Slider | null
    if (!slider) slider = sliderObject.createComponent(Slider.getTypeName()) as Slider
    this.slider = slider

    // Pre-init configuration through the public setters (buffered until initialize()).
    slider.size = new vec3(SLIDER_W, SLIDER_H, 1)
    slider.numberOfSegments = SLIDER_POSITIONS
    slider.segmented = true
    this.applyToSlider()

    slider.onInitialized.add(() => {
      slider.size = new vec3(SLIDER_W, SLIDER_H, 1)
      // Pinch only (brief): no Poke.
      slider.interactable.targetingMode = 3
      // Re-apply whatever was pushed before the slider initialised.
      this.applyToSlider()
    })

    // Release commits (and any tap commit) arrive here; programmatic writes are guarded.
    slider.onValueChange.add((value: number) => {
      if (this.suppressSliderEmit) return
      this.handleUserValue(value)
    })
    // Live feedback while the wearer drags; isDragging is false for programmatic syncs.
    slider.onKnobMoved.add((value: number) => {
      if (this.suppressSliderEmit || !slider.isDragging) return
      this.handleUserValue(value)
    })

    const item = this.ensureFlexItem(sliderObject)
    item.overrideWidth = SLIDER_W
    item.overrideHeight = SLIDER_H
    item.flexGrow = 0
    item.flexShrink = 0
    column.addItems([item])
  }

  // Mirrors UIKitHelpers.addButton exactly, but on an adopt-or-create object with the plan's name.
  private buildStartButton(buttonObject: SceneObject, column: FlexLayout, icon: Texture | undefined): void {
    let button = buttonObject.getComponent(Button.getTypeName()) as Button | null
    if (!button) button = buttonObject.createComponent(Button.getTypeName()) as Button
    const btn = button

    // Pre-init variant: must precede size and every init-dependent write.
    btn.setVariant({theme: UI_THEME, shape: "Rectangle", style: "Primary"})
    btn.size = new vec3(BUTTON_W, BUTTON_H, 1)
    fitElementCollider(btn, BUTTON_W, BUTTON_H)
    btn.onInitialized.add(() => {
      btn.size = new vec3(BUTTON_W, BUTTON_H, 1)
      fitElementCollider(btn, BUTTON_W, BUTTON_H)
      // Pinch only (brief): 3 = TargetingMode.Direct | TargetingMode.Indirect, no Poke.
      btn.interactable.targetingMode = 3
    })

    // Companion label on the button's own SceneObject.
    addButtonLabel(buttonObject, "Start game", "Button", {leadingIcon: icon})

    const item = this.ensureFlexItem(buttonObject)
    item.overrideWidth = BUTTON_W
    item.overrideHeight = BUTTON_H
    item.flexGrow = 0
    item.flexShrink = 0
    column.addItems([item])

    // Report intent only; Main decides when to hide the panel.
    btn.onTriggerUp.add(() => {
      this.onStartGameEvent.invoke()
    })
  }

  // ─── Slider <-> seconds ────────────────────────────────────────────────

  private handleUserValue(value: number): void {
    const seconds = this.valueToSeconds(value)
    if (seconds === this.turnLengthSec) return
    this.turnLengthSec = seconds
    this.renderReadout()
    this.onTurnLengthChangedEvent.invoke(seconds)
  }

  private applyToSlider(): void {
    const slider = this.slider
    if (!slider || isNull(slider)) return
    const target = this.secondsToValue(this.turnLengthSec)
    this.suppressSliderEmit = true
    try {
      // Safe before initialize(): the value is stored and used for the first knob layout.
      slider.updateCurrentValue(target, false)
    } finally {
      this.suppressSliderEmit = false
    }
  }

  private snapSeconds(seconds: number): number {
    const snapped = Math.round(seconds / STEP_SEC) * STEP_SEC
    return Math.min(MAX_SEC, Math.max(MIN_SEC, snapped))
  }

  private valueToSeconds(value: number): number {
    const index = Math.min(SLIDER_INTERVALS, Math.max(0, Math.round(value * SLIDER_INTERVALS)))
    return MIN_SEC + index * STEP_SEC
  }

  private secondsToValue(seconds: number): number {
    const value = (seconds - MIN_SEC) / (MAX_SEC - MIN_SEC)
    return Math.min(1, Math.max(0, value))
  }

  private formatSeconds(seconds: number): string {
    return `${seconds} s`
  }

  private renderReadout(): void {
    const readout = this.readout
    if (!readout || isNull(readout)) return
    readout.text = this.formatSeconds(this.turnLengthSec)
  }

  // ─── Helpers ───────────────────────────────────────────────────────────

  private ready(): boolean {
    if (this.built && this.root && !isNull(this.root)) return true
    if (!this.warnedNotBuilt) {
      this.warnedNotBuilt = true
      print(`${TAG} not built, call ignored`)
    }
    return false
  }

  private ensureFlexItem(sceneObject: SceneObject): FlexItem {
    const existing = sceneObject.getComponent(FlexItem.getTypeName()) as FlexItem | null
    if (existing) return existing
    return sceneObject.createComponent(FlexItem.getTypeName()) as FlexItem
  }

  /** Sets only the local Z (the content-layer lift); the layout owns x/y. */
  private setContentZ(sceneObject: SceneObject): void {
    const transform = sceneObject.getTransform()
    const p = transform.getLocalPosition()
    transform.setLocalPosition(new vec3(p.x, p.y, CONTENT_Z))
  }

  private findDirectChild(parent: SceneObject, name: string): SceneObject | null {
    const count = parent.getChildrenCount()
    for (let i = 0; i < count; i++) {
      const child = parent.getChild(i)
      if (child.name === name) return child
    }
    return null
  }

  /**
   * Uses the scene-authored child when present (moved after the backing so it draws on top of it),
   * otherwise creates it on the root's layer.
   */
  private adoptOrCreate(root: SceneObject, name: string, adopted: SceneObject | null): SceneObject {
    if (adopted && !isNull(adopted)) {
      reappendChild(adopted)
      return adopted
    }
    return createChildSceneObjectWithParentLayer(name, root)
  }

  private resolveRoot(): SceneObject | null {
    if (this.setupPanelRoot && !isNull(this.setupPanelRoot)) return this.setupPanelRoot
    const own = this.getSceneObject()
    if (own.name === ROOT_NAME) return own
    const rootCount = global.scene.getRootObjectsCount()
    for (let i = 0; i < rootCount; i++) {
      const found = this.findByName(global.scene.getRootObject(i), ROOT_NAME)
      if (found) return found
    }
    return null
  }

  private findByName(sceneObject: SceneObject, name: string): SceneObject | null {
    if (sceneObject.name === name) return sceneObject
    const count = sceneObject.getChildrenCount()
    for (let i = 0; i < count; i++) {
      const found = this.findByName(sceneObject.getChild(i), name)
      if (found) return found
    }
    return null
  }
}
