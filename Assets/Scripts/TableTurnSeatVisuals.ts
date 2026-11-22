/**
 * TableTurnSeatVisuals
 *
 * Owns: the three tinted mesh visuals of the turn tracker.
 *   1. SeatGlow: shows / hides the authored SeatGlow root, moves it to the
 *      active seat's pose and tints it with the glow colour.
 *   2. TimerRing mesh child: tinted by timer state, gently pulsed in scale
 *      while amber (about its visual centre, not its grounded origin).
 *   3. RoundDisc mesh child: dim by default, bright for a flash window, then
 *      dim again.
 * Expects: no @inputs. This is a plain class, not a component. TableTurnMain
 *   constructs it in its OnStartEvent handler and passes in refs that come
 *   from Main's own @inputs.
 * Must not:
 *   - touch the transform or the enabled flag of TimerRingRoot or
 *     RoundDiscRoot (TableTurnTableLabelsUI owns those roots). Only the mesh
 *     CHILDREN under them are tinted, and only the ring mesh child is scaled.
 *   - create text or import UIKit.
 *   - create SceneObjects.
 *   - call any animation clip API (all meshes are static).
 */

import {
  AMBER_PULSE_AMPLITUDE,
  AMBER_PULSE_HZ,
  ROUND_DISC_BRIGHT_COLOR,
  ROUND_DISC_DIM_COLOR,
  Rgba,
  SEAT_COUNT,
  SEAT_POSES,
  TIMER_NORMAL_COLOR,
  TIMER_PAUSED_COLOR,
  TimerState
} from "./TableTurnSceneContracts"

export interface TableTurnSeatVisualsRefs {
  /** Authored root at scene root (local == world); the SeatGlowStrip GLB instance is under it. */
  seatGlow: SceneObject
  /** The TimerRing GLB mesh child under TimerRingRoot. */
  timerRingMesh: SceneObject
  /** The RoundDisc GLB mesh child under RoundDiscRoot. */
  roundDiscMesh: SceneObject
}

export interface TableTurnSeatVisualsColors {
  glow: vec4
  amber: vec4
  red: vec4
}

const LOG_TAG = "[TableTurnSeatVisuals] "
const DEG_TO_RAD = Math.PI / 180
const MIN_AABB_EXTENT_CM = 0.0001

function rgbaToVec4(c: Rgba): vec4 {
  return new vec4(c[0], c[1], c[2], c[3])
}

function isMissing(obj: SceneObject | null | undefined): boolean {
  return obj === null || obj === undefined || isNull(obj)
}

export class TableTurnSeatVisuals {
  private readonly seatGlow: SceneObject | null
  private readonly timerRingMesh: SceneObject | null
  private readonly roundDiscMesh: SceneObject | null

  private readonly colors: TableTurnSeatVisualsColors
  private readonly timerNormalColor: vec4
  private readonly timerPausedColor: vec4
  private readonly discDimColor: vec4
  private readonly discBrightColor: vec4

  private glowVisuals: RenderMeshVisual[] = []
  private ringVisuals: RenderMeshVisual[] = []
  private discVisuals: RenderMeshVisual[] = []

  private ringBaseScale: vec3 = vec3.one()
  private ringBasePosition: vec3 = vec3.zero()
  private pivotOffset: vec3 = vec3.zero()
  private pivotComputed = false

  private pulsing = false
  private pulseT = 0
  private flashRemainingSec = 0
  private tintWarned = false

  constructor(refs: TableTurnSeatVisualsRefs, colors: TableTurnSeatVisualsColors) {
    this.colors = colors
    this.timerNormalColor = rgbaToVec4(TIMER_NORMAL_COLOR)
    this.timerPausedColor = rgbaToVec4(TIMER_PAUSED_COLOR)
    this.discDimColor = rgbaToVec4(ROUND_DISC_DIM_COLOR)
    this.discBrightColor = rgbaToVec4(ROUND_DISC_BRIGHT_COLOR)

    this.seatGlow = this.acceptRef(refs ? refs.seatGlow : null, "seatGlow")
    this.timerRingMesh = this.acceptRef(refs ? refs.timerRingMesh : null, "timerRingMesh")
    this.roundDiscMesh = this.acceptRef(refs ? refs.roundDiscMesh : null, "roundDiscMesh")

    this.glowVisuals = this.prepareVisuals(this.seatGlow)
    this.ringVisuals = this.prepareVisuals(this.timerRingMesh)
    this.discVisuals = this.prepareVisuals(this.roundDiscMesh)

    this.tint(this.glowVisuals, this.colors.glow)
    this.tint(this.ringVisuals, this.timerNormalColor)
    this.tint(this.discVisuals, this.discDimColor)

    if (this.seatGlow) {
      this.seatGlow.enabled = false
    }

    if (this.timerRingMesh) {
      const t = this.timerRingMesh.getTransform()
      this.ringBaseScale = t.getLocalScale()
      this.ringBasePosition = t.getLocalPosition()
    }
  }

  setGlowVisible(visible: boolean): void {
    if (isMissing(this.seatGlow)) {
      return
    }
    this.seatGlow!.enabled = visible
  }

  /** Out-of-range seat is ignored. */
  moveGlowToSeat(seat: number): void {
    if (isMissing(this.seatGlow)) {
      return
    }
    if (!isFinite(seat) || Math.floor(seat) !== seat || seat < 0 || seat >= SEAT_COUNT) {
      return
    }
    const pose = SEAT_POSES[seat]
    if (!pose) {
      return
    }
    // The strip is a grounded mesh: its origin is its base, so the pose is
    // used as is (no height offset) and the strip is never scaled.
    const t = this.seatGlow!.getTransform()
    const p = pose.glowPositionCm
    t.setWorldPosition(new vec3(p.x, p.y, p.z))
    t.setWorldRotation(quat.fromEulerAngles(0, pose.glowYawDeg * DEG_TO_RAD, 0))
  }

  /** Tints the ring. 'amber' starts the pulse; any other state stops it. */
  setTimerState(state: TimerState): void {
    let color: vec4
    switch (state) {
      case "amber":
        color = this.colors.amber
        break
      case "red":
        color = this.colors.red
        break
      case "paused":
        color = this.timerPausedColor
        break
      default:
        color = this.timerNormalColor
        break
    }
    this.tint(this.ringVisuals, color)

    if (state === "amber") {
      if (!this.pulsing) {
        this.pulsing = true
        this.pulseT = 0
      }
    } else {
      this.stopPulse()
    }
  }

  /** Bright now, back to dim after durationSec (counted down by update). */
  flashRoundDisc(durationSec: number): void {
    if (!isFinite(durationSec) || durationSec <= 0) {
      return
    }
    this.flashRemainingSec = durationSec
    this.tint(this.discVisuals, this.discBrightColor)
  }

  /** Advances the amber pulse and the flash countdown. */
  update(dt: number): void {
    if (!isFinite(dt) || dt <= 0) {
      return
    }

    if (this.flashRemainingSec > 0) {
      this.flashRemainingSec -= dt
      if (this.flashRemainingSec <= 0) {
        this.flashRemainingSec = 0
        this.tint(this.discVisuals, this.discDimColor)
      }
    }

    if (this.pulsing) {
      this.pulseT += dt
      this.applyPulse()
    }
  }

  // ---- internals ----

  private acceptRef(obj: SceneObject | null | undefined, name: string): SceneObject | null {
    if (isMissing(obj)) {
      print(LOG_TAG + "missing ref '" + name + "'; its visual is skipped")
      return null
    }
    return obj as SceneObject
  }

  /** Collects every RenderMeshVisual under root and gives each its own material. */
  private prepareVisuals(root: SceneObject | null): RenderMeshVisual[] {
    const out: RenderMeshVisual[] = []
    if (isMissing(root)) {
      return out
    }
    this.collectVisuals(root as SceneObject, out)
    for (let i = 0; i < out.length; i++) {
      const visual = out[i]
      try {
        const mat = visual.mainMaterial
        if (mat && !isNull(mat)) {
          visual.mainMaterial = mat.clone()
        }
      } catch (e) {
        print(LOG_TAG + "could not clone material on '" + visual.getSceneObject().name + "': " + e)
      }
    }
    return out
  }

  private collectVisuals(obj: SceneObject, out: RenderMeshVisual[]): void {
    if (isMissing(obj)) {
      return
    }
    const found = obj.getComponents("Component.RenderMeshVisual")
    for (let i = 0; i < found.length; i++) {
      if (found[i] && !isNull(found[i])) {
        out.push(found[i])
      }
    }
    const count = obj.getChildrenCount()
    for (let i = 0; i < count; i++) {
      this.collectVisuals(obj.getChild(i), out)
    }
  }

  private tint(visuals: RenderMeshVisual[], color: vec4): void {
    for (let i = 0; i < visuals.length; i++) {
      try {
        const visual = visuals[i]
        if (!visual || isNull(visual)) {
          continue
        }
        const mat = visual.mainMaterial
        if (!mat || isNull(mat)) {
          continue
        }
        // The primitive GLB materials are unlit with a near-white base colour
        // meant for runtime tinting.
        ;(mat.mainPass as any).baseColor = color
      } catch (e) {
        if (!this.tintWarned) {
          this.tintWarned = true
          print(LOG_TAG + "could not set baseColor on a material pass: " + e)
        }
      }
    }
  }

  private applyPulse(): void {
    if (isMissing(this.timerRingMesh)) {
      return
    }
    if (!this.pivotComputed) {
      // Computed while the ring is still at its base scale and position.
      this.pivotOffset = this.computePivotOffset()
      this.pivotComputed = true
    }
    const k = 1 + AMBER_PULSE_AMPLITUDE * Math.sin(2 * Math.PI * AMBER_PULSE_HZ * this.pulseT)
    const t = this.timerRingMesh!.getTransform()
    t.setLocalScale(this.ringBaseScale.uniformScale(k))
    // The GLB origin is the bottom of the ring. Shift the origin so the
    // visual centre stays fixed while the scale changes.
    t.setLocalPosition(this.ringBasePosition.add(this.pivotOffset.uniformScale(1 - k)))
  }

  private stopPulse(): void {
    const wasPulsing = this.pulsing
    this.pulsing = false
    this.pulseT = 0
    if (!wasPulsing || isMissing(this.timerRingMesh)) {
      return
    }
    const t = this.timerRingMesh!.getTransform()
    t.setLocalScale(this.ringBaseScale)
    t.setLocalPosition(this.ringBasePosition)
  }

  /** Visual centre of the ring in parent space, relative to its base local position. */
  private computePivotOffset(): vec3 {
    try {
      let min: vec3 | null = null
      let max: vec3 | null = null
      for (let i = 0; i < this.ringVisuals.length; i++) {
        const visual = this.ringVisuals[i]
        if (!visual || isNull(visual)) {
          continue
        }
        const vMin = visual.worldAabbMin()
        const vMax = visual.worldAabbMax()
        if (min === null || max === null) {
          min = vMin
          max = vMax
        } else {
          min = new vec3(Math.min(min.x, vMin.x), Math.min(min.y, vMin.y), Math.min(min.z, vMin.z))
          max = new vec3(Math.max(max.x, vMax.x), Math.max(max.y, vMax.y), Math.max(max.z, vMax.z))
        }
      }
      if (min === null || max === null) {
        return vec3.zero()
      }
      const extent = max.sub(min)
      const finite =
        isFinite(extent.x) && isFinite(extent.y) && isFinite(extent.z) &&
        isFinite(min.x) && isFinite(min.y) && isFinite(min.z)
      if (!finite || extent.length < MIN_AABB_EXTENT_CM) {
        return vec3.zero()
      }
      const centreWorld = min.add(max).uniformScale(0.5)
      const parent = this.timerRingMesh!.getParent()
      let centreInParent = centreWorld
      if (parent && !isNull(parent)) {
        centreInParent = parent.getTransform().getInvertedWorldTransform().multiplyPoint(centreWorld)
      }
      const offset = centreInParent.sub(this.ringBasePosition)
      if (!isFinite(offset.x) || !isFinite(offset.y) || !isFinite(offset.z)) {
        return vec3.zero()
      }
      return offset
    } catch (e) {
      print(LOG_TAG + "could not compute the ring pivot; pulsing about the mesh origin: " + e)
      return vec3.zero()
    }
  }
}
