# Table Turn UI: shared doctrine for module agents

Read this whole file first. You author exactly ONE file (named in your prompt). Do not touch any other file. No git. No `sleep`.

## Resolved facts

- Project: <project>. Lens Studio 5.25.0. UIKit 4.0.0, InteractionKit 4.0.0, Motion 4.0.0, Icons 4.0.0 (package folders `UIKit.lspkg`, `InteractionKit.lspkg`).
- Contract: <claude-plugins>/ls-extensions/ls-clad/1.1.0/skills/specs-build-ui/references/uikit-4.0.md (read it). All UIKit imports start with `UIKit.lspkg/Scripts/`. IK imports start with `InteractionKit.lspkg/`.
- Helper: version gate PASSED. `<project>/Assets/Scripts/UIKitHelpers.ts` exists (read it, including its doc comments, they are rules). Import from `"./UIKitHelpers"`. Do not edit it.
- Installed declarations (read-only, confirm any symbol not in the reference or helper before using it): `<project>/Cache/TypeScript/Src/Packages/UIKit.lspkg/Scripts/...` and `.../InteractionKit.lspkg/...`. Never edit `Cache/`.
- Plan (poses, sizes): <project>/.clad/steps/plan.json (`spatial_layout`, `seat_poses`, `interactables`).

## Events and public API (fixed, never rename or change a signature)

```ts
import Event, {PublicApi} from "InteractionKit.lspkg/Utils/Event"
private readonly onFooEvent = new Event<number>()
public readonly onFoo: PublicApi<number> = this.onFooEvent.publicApi()
```

Events are `public readonly` fields initialised at declaration (so the scripts step can `.add()` in its own onAwake/OnStart regardless of order). Public methods exactly as given in your prompt. You may add extra public methods if truly needed; report them.

## Component shape

- `@component export class <Name> extends BaseScriptComponent`.
- Build EVERYTHING synchronously in `onAwake()` (object creation, component creation, event wiring). The Main script calls your setters from its `OnStartEvent`, possibly before your own OnStart; every public method must work right after onAwake and must be null-safe (if build failed, log once and no-op).
- State pushed before a UIKit widget initialises must not be lost: keep the value in a private field, apply to the widget immediately if safe, and re-apply in `widget.onInitialized.add(...)`.
- Never defer wiring into a per-frame retry. Wire widget events right after creating the widget (helper `addButton` does this).
- No `requireAsset` at module top level. Icons: only inside `onAwake`, wrapped in try/catch, falling back to text-only on failure.
- `print()` one line at the end of onAwake: `[<ClassName>] built` (runtime attach evidence).
- Numeric/color `@input`s: a serialized-unset numeric arrives as 0. Guard in code (`const v = this.x > 0 ? this.x : DEFAULT`). Keep inputs few.

## Roots (scene-authored hosts; the bootstrap step creates them at plan poses, at scene root, scale 1)

Resolve each root in this order, then FAIL CLOSED (print `[<Class>] root <name> not found` and return; no create fallback):
1. an `@input @allowUndefined` SceneObject input (one per root, named e.g. `setupPanelRoot`),
2. `this.getSceneObject()` if its `.name` equals the root name,
3. a recursive name search from the scene roots (`global.scene.getRootObjectsCount()` / `getRootObject(i)`, then `getChild(i)` / `getChildrenCount()`). Write this as a small private method in your file.

Never set a root's position, rotation or scale (exception: TimerRingRoot pose in `moveTimerToSeat`, which that module owns). No billboard, no follow, no Frame (Frame adds 4 cm margins and grab chrome; brief sizes are FULL visible extents). Backings are `RoundedRectangle` via `makeCardRect`.

Named interactable children (`interactables` in the plan) are adopt-or-create: if the root already has a direct child with that name, use it; otherwise create it. Final SceneObject names must match the plan exactly (tests target them by name). Helper `addButton` names its object `Btn-<label>`; rename afterwards: `result.button.sceneObject.name = "BtnUndo"` (or build it on an adopted object following the helper body exactly).

## Layout and depth rules

- Flex only for siblings (helper `flexRow` / `flexColumn` / `flexChild` / `addRowText` / `addColumnText` / `addButton` / `dynamicText`). No sibling placement by x/y math. `localPosition` only for a +Z lift.
- When the plan says an interactable's parent is the root, put the `FlexLayout` on the root itself (configure it exactly like the body of helper `makeFlex`: `autoDiscoverItemsOnStart = false` first, direction, width, height, gaps, padding, justify, align) so buttons are direct children. Read the installed `FlexLayout.ts` to confirm how a root layout with no parent layout gets laid out (e.g. whether you must call `refreshChildren()` / a layout method after adding items) and do what it requires.
- Canvas: every surface that stacks a backing plus content gets `new CanvasController(host).ensure(new vec2(w, h))` (import from `UIKit.lspkg/Scripts/Utility/CanvasController`) on the host that carries the backing and content. Do NOT put a Canvas on a root that also holds a 3D mesh child (TimerRingRoot, RoundDiscRoot): put it on your own label child host instead.
- Depth: backing plate at the host plane; ONE +Z lift for the content layer (helper constants `PANEL_CONTENT_Z_LIFT`, `DYNAMIC_TEXT_Z_OFFSET`); do not stagger per nesting level beyond what the helpers already do.
- A backing `RoundedRectangle` goes on its own child object created BEFORE the content objects (hierarchy order is draw order).
- FlexItem naked-item trap (helper comments): a FlexItem on a bare wrapper gets scaled. Use the helpers, keep `flexShrink = 0`, `flexGrow = 0` on wrappers, and declare both override width and height.
- `dynamicText` adds a FlexItem and registers with the parent's FlexLayout if the parent has one. For a raw Text that is NOT a flex cell (single centred label on a plate), create `Component.Text` yourself mirroring helper `baseText` (depthTest true, centre alignments, overflow) and size it with `applyTextRole` then, if needed, override `t.size`.

## Text

- `Text.size` / `ElementContent.textSize` is an em-square font number: cm = size / 43.886. Helper roles are calibrated for 110 cm. Surfaces here sit 47 to 115 cm away and have brief-fixed extents, so after applying a role you may set an explicit size that fits the extent; fit rule: glyph advance is about 0.55 x em per character; the longest string listed in your prompt must fit inside the surface width minus 1 cm.
- Live or coloured text (scores, timer, chip, round, readout) is raw `Component.Text` (helper `dynamicText` or your own as above), updated with `t.text = ...` and `t.textFill.color = ...`. Static labels and button faces use ElementContent via helpers.

## Theme (additive display: light only, nothing dark)

System 3.0 only (`"System3"`). Button styles: `Primary` for the one primary action per surface, `Secondary` otherwise; shape `Rectangle`. Do not call `applyTheme()`.

Shared colours (define as `const` in your file, vec4 RGBA):

- WARM_WHITE `(1.0, 0.96, 0.88, 1)`: normal text
- PALE_GOLD `(1.0, 0.88, 0.55, 1)`: accents, titles
- AMBER `(1.0, 0.69, 0.2, 1)`: state `amber`
- CORAL_RED `(1.0, 0.36, 0.3, 1)`: state `red`
- PAUSED `(1.0, 0.96, 0.88, 0.6)`: state `paused`
- PALE_CYAN `(0.6, 0.95, 1.0, 1)`: selection outline
- PLATE_FILL `(1.0, 0.93, 0.8, 0.10)`: faint warm backing fill (never the helper's dark `CARD_COLOR`)
- PLATE_BORDER `(1.0, 0.93, 0.8, 0.45)`: soft backing outline

State to colour: `normal` WARM_WHITE, `amber` AMBER, `red` CORAL_RED, `paused` PAUSED.

## Raw IK pinch targets (seat tags, timer ring)

`import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"`. On the target object: a `Physics.ColliderComponent` with a box `Shape` (`Shape.createBoxShape()`, `.size = new vec3(w, h, 1)`), `fitVisual = false`, then `createComponent(Interactable.getTypeName())`. Pinch = `interactable.onTriggerEnd.add(...)`. Hover highlight = `onHoverEnter` / `onHoverExit` (brighten the outline or text). Confirm members in the installed `Interactable.ts` before use.

## Icons (resolved by icon-selector, verified on disk)

`Assets/Icons/play_arrow.png`, `Assets/Icons/skip_next.png`, `Assets/Icons/timer.png`, `Assets/Icons/remove.png`. From `Assets/Scripts/` the path is `requireAsset("../Icons/<name>.png") as Texture`. `undo` and `add` FAILED: never reference them. Use only the icon(s) your prompt names.

## Verify before you return

You cannot compile. Instead: re-read your file once against (a) every import path existing under `Cache/TypeScript/Src/Packages/` or `./UIKitHelpers`, (b) every non-helper member you call existing in the installed declaration with that signature, (c) the exact public API in your prompt. The parent runs the real type-check.

## Return (your final reply, short)

A JSON fragment: `{path, class_name, public_methods[], events[], added_methods[], inputs[] (name, type, purpose), roots[], created_children[] (names), icons_used[], text_only_fallbacks[], attach_note, deviations[]}` plus at most 5 lines of notes on anything unverified.
