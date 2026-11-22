/**
 * TableTurnMain
 *
 * Owns: the single TableTurnState instance and all orchestration. Ticks the
 * state on UpdateEvent, subscribes to the four UI modules' events, and pushes
 * state to the UI modules, the seat visuals and the audio controller after
 * every change. Exposes the test surface: getState(), setTurnLengthSeconds(),
 * advanceTimeForTest().
 * Expects (@input, wired by the bootstrap): the four UI modules, SeatGlow,
 * the TimerRing and RoundDisc mesh wrappers, SeatAudioAnchor, three audio
 * tracks (optional), plus the tunable settings below.
 * Must not: create text or import UIKit, create authored roots, move
 * TimerRingRoot or RoundDiscRoot (TableTurnTableLabelsUI owns them), or touch
 * any sibling ScriptComponent from onAwake.
 */

import { TableTurnAudioController } from "./TableTurnAudioController"
import { TableTurnControlStripUI } from "./TableTurnControlStripUI"
import { SEAT_COUNT, SEAT_NAMES, SEAT_POSES } from "./TableTurnSceneContracts"
import { TableTurnSeatTagsUI } from "./TableTurnSeatTagsUI"
import { TableTurnSeatVisuals } from "./TableTurnSeatVisuals"
import { TableTurnSetupUI } from "./TableTurnSetupUI"
import {
  clockText,
  ringText,
  TableTurnChange,
  TableTurnSnapshot,
  TableTurnState
} from "./TableTurnState"
import { TableTurnTableLabelsUI } from "./TableTurnTableLabelsUI"

@component
export class TableTurnMain extends BaseScriptComponent {
  // ---- Settings ----

  @input
  @hint("Turn length shown on the setup slider at launch, in seconds.")
  @widget(new SliderWidget(30, 180, 15))
  defaultTurnLengthSec: number = 60

  @input
  @hint("Seconds left at which the ring and now chip turn amber.")
  amberThresholdSec: number = 10

  @input
  @hint("How long a pinched seat tag stays the target of +1 / -1, in seconds.")
  seatSelectSec: number = 5

  @input
  @hint("How long the round counter stays bright when a new round starts, in seconds.")
  roundFlashSec: number = 2

  @input
  @hint("Active seat glow strip colour. Keep it light: the display is additive.")
  @widget(new ColorWidget())
  glowColor: vec4 = new vec4(1.0, 0.86, 0.55, 1.0)

  @input
  @hint("Timer ring colour at the amber threshold.")
  @widget(new ColorWidget())
  amberColor: vec4 = new vec4(1.0, 0.7, 0.2, 1.0)

  @input
  @hint("Timer ring colour at zero.")
  @widget(new ColorWidget())
  redColor: vec4 = new vec4(1.0, 0.36, 0.3, 1.0)

  @input
  @hint("Wireframe every collider in the scene (takes effect on preview restart).")
  debugColliders: boolean = false

  // ---- UI modules (typed as the class; wired to each module's ScriptComponent) ----

  @input
  setupUI!: TableTurnSetupUI

  @input
  controlStripUI!: TableTurnControlStripUI

  @input
  seatTagsUI!: TableTurnSeatTagsUI

  @input
  tableLabelsUI!: TableTurnTableLabelsUI

  // ---- Authored scene refs ----

  @input
  @hint("SeatGlow unit root (moved to the active seat).")
  seatGlow!: SceneObject

  @input
  @hint("TimerRing mesh wrapper under TimerRingRoot (tinted and pulsed).")
  timerRingMesh!: SceneObject

  @input
  @hint("RoundDisc mesh wrapper under RoundDiscRoot (brightened on a new round).")
  roundDiscMesh!: SceneObject

  @input
  @hint("Empty anchor the spatial time-up chime plays from.")
  seatAudioAnchor!: SceneObject

  // ---- Audio tracks (optional: an unwired track is a silent no-op) ----

  @input
  @allowUndefined
  timeUpChimeTrack: AudioTrackAsset

  @input
  @allowUndefined
  roundTickTrack: AudioTrackAsset

  @input
  @allowUndefined
  scorePopTrack: AudioTrackAsset

  // ---- Private ----

  private state!: TableTurnState
  private visuals: TableTurnSeatVisuals | null = null
  private audio: TableTurnAudioController | null = null
  private started = false
  private refsOk = false
  private lastKeys: { [key: string]: string } = {}

  onAwake(): void {
    // The state is plain data, so the test surface is readable even if wiring fails.
    this.state = new TableTurnState({
      turnLengthSec: this.defaultTurnLengthSec,
      amberThresholdSec: this.amberThresholdSec,
      seatSelectSec: this.seatSelectSec
    })

    this.refsOk = this.validateRefs()
    if (!this.refsOk) {
      return
    }

    // Engine components only (no sibling scripts are touched here).
    this.audio = new TableTurnAudioController({
      seatAudioAnchor: this.seatAudioAnchor,
      sfxHost: this.getSceneObject(),
      timeUpChimeTrack: this.timeUpChimeTrack ? this.timeUpChimeTrack : null,
      roundTickTrack: this.roundTickTrack ? this.roundTickTrack : null,
      scorePopTrack: this.scorePopTrack ? this.scorePopTrack : null
    })

    this.createEvent("OnStartEvent").bind(() => this.onStart())
    this.createEvent("UpdateEvent").bind(() => this.onUpdate())
  }

  // ---- Public test surface ----

  getState(): TableTurnSnapshot {
    return this.state.snapshot()
  }

  /** Setup phase only. Clamps 30..180, snaps to 15, and updates the slider. */
  setTurnLengthSeconds(seconds: number): void {
    if (this.state.snapshot().phase !== "setup") {
      return
    }
    this.state.setTurnLength(seconds)
    if (this.started) {
      this.setupUI.setTurnLength(this.state.snapshot().turnLengthSec)
      this.render()
    }
  }

  /** Runs the same path as the per-frame tick. */
  advanceTimeForTest(seconds: number): void {
    this.step(seconds)
  }

  // ---- Lifecycle ----

  private validateRefs(): boolean {
    const missing: string[] = []
    if (!this.setupUI) missing.push("setupUI")
    if (!this.controlStripUI) missing.push("controlStripUI")
    if (!this.seatTagsUI) missing.push("seatTagsUI")
    if (!this.tableLabelsUI) missing.push("tableLabelsUI")
    if (isNull(this.seatGlow)) missing.push("seatGlow")
    if (isNull(this.timerRingMesh)) missing.push("timerRingMesh")
    if (isNull(this.roundDiscMesh)) missing.push("roundDiscMesh")
    if (isNull(this.seatAudioAnchor)) missing.push("seatAudioAnchor")
    if (missing.length > 0) {
      print("TableTurnMain: required @input not wired: " + missing.join(", ") + ". Check the bootstrap wiring.")
      return false
    }
    return true
  }

  private onStart(): void {
    this.visuals = new TableTurnSeatVisuals(
      {
        seatGlow: this.seatGlow,
        timerRingMesh: this.timerRingMesh,
        roundDiscMesh: this.roundDiscMesh
      },
      { glow: this.glowColor, amber: this.amberColor, red: this.redColor }
    )

    this.setupUI.onTurnLengthChanged.add((seconds: number) => this.onTurnLengthChanged(seconds))
    this.setupUI.onStartGame.add(() => this.onStartGame())
    this.controlStripUI.onUndo.add(() => this.apply(this.state.undo()))
    this.controlStripUI.onMinusOne.add(() => this.apply(this.state.addScore(-1)))
    this.controlStripUI.onPlusOne.add(() => this.apply(this.state.addScore(1)))
    this.controlStripUI.onNextTurn.add(() => this.apply(this.state.nextTurn()))
    this.seatTagsUI.onSeatTagPinched.add((seat: number) => this.apply(this.state.selectSeat(seat)))
    this.tableLabelsUI.onTimerPinched.add(() => this.apply(this.state.togglePause()))

    this.started = true

    // Opening presentation: setup panel only.
    this.setupUI.setTurnLength(this.state.snapshot().turnLengthSec)
    this.setupUI.showSetupPanel()
    this.controlStripUI.hideControlStrip()
    this.render()

    if (this.debugColliders) {
      const rootCount = global.scene.getRootObjectsCount()
      for (let i = 0; i < rootCount; i++) {
        this.setColliderDebugAll(global.scene.getRootObject(i), true)
      }
    }
  }

  private onUpdate(): void {
    if (!this.started) {
      return
    }
    this.step(getDeltaTime())
  }

  private step(dt: number): void {
    if (!(dt > 0)) {
      return
    }
    const change = this.state.tick(dt)
    if (this.started && this.visuals) {
      this.visuals.update(dt)
    }
    this.apply(change)
  }

  // ---- UI event handlers ----

  private onTurnLengthChanged(seconds: number): void {
    this.state.setTurnLength(seconds)
    const snapped = this.state.snapshot().turnLengthSec
    if (snapped !== seconds && this.state.snapshot().phase === "setup") {
      this.setupUI.setTurnLength(snapped)
    }
  }

  private onStartGame(): void {
    // The state already holds the turn length: every slider change and every
    // setTurnLengthSeconds() call lands there first.
    const change = this.state.start()
    if (!change.changed) {
      return
    }
    this.setupUI.hideSetupPanel()
    this.controlStripUI.showControlStrip()
    this.apply(change)
  }

  // ---- State -> presentation ----

  /** One-shot effects for a change, then a full (diffed) repaint. */
  private apply(change: TableTurnChange): void {
    if (!this.started) {
      return
    }
    if (change.scoredSeat !== null) {
      this.seatTagsUI.popScore(change.scoredSeat)
      if (this.audio) this.audio.playScorePop()
    }
    if (change.roundStarted) {
      this.tableLabelsUI.flashRound(this.roundFlashSec)
      if (this.visuals) this.visuals.flashRoundDisc(this.roundFlashSec)
      if (this.audio) this.audio.playRoundTick()
    }
    if (change.timeUpReached && this.audio) {
      const p = SEAT_POSES[this.state.snapshot().activeSeat].tagPositionCm
      this.audio.playTimeUpChime(new vec3(p.x, p.y, p.z))
    }
    if (change.changed || change.roundStarted || change.timeUpReached || change.scoredSeat !== null) {
      this.render()
    }
  }

  /** Returns true when the value for `key` differs from the last one pushed. */
  private dirty(key: string, value: string): boolean {
    if (this.lastKeys[key] === value) {
      return false
    }
    this.lastKeys[key] = value
    return true
  }

  private render(): void {
    if (!this.started) {
      return
    }
    const s = this.state.snapshot()
    const playing = s.phase === "playing"

    for (let seat = 0; seat < SEAT_COUNT; seat++) {
      if (this.dirty("score" + seat, "" + s.scores[seat])) {
        this.seatTagsUI.setScore(seat, s.scores[seat])
      }
      const active = playing && seat === s.activeSeat
      const selected = playing && seat === s.selectedSeat
      if (this.dirty("tag" + seat, active + "|" + selected)) {
        this.seatTagsUI.setTagState(seat, active, selected)
      }
    }

    if (this.dirty("round", "" + s.round)) {
      this.tableLabelsUI.setRound(s.round)
    }
    if (this.dirty("timerVisible", "" + playing)) {
      this.tableLabelsUI.setTimerVisible(playing)
      if (this.visuals) this.visuals.setGlowVisible(playing)
    }
    if (playing && this.dirty("seat", "" + s.activeSeat)) {
      this.tableLabelsUI.moveTimerToSeat(s.activeSeat)
      if (this.visuals) this.visuals.moveGlowToSeat(s.activeSeat)
    }
    if (this.dirty("timerState", s.timerState)) {
      if (this.visuals) this.visuals.setTimerState(s.timerState)
    }
    const ring = ringText(s)
    if (this.dirty("ring", ring + "|" + s.timerState)) {
      this.tableLabelsUI.setTimerDisplay(ring, s.timerState)
    }
    const name = SEAT_NAMES[s.activeSeat]
    const clock = clockText(s)
    if (this.dirty("chip", name + "|" + clock + "|" + s.timerState)) {
      this.controlStripUI.setNowChip(name, clock, s.timerState)
    }
  }

  // ---- Debug ----

  private setColliderDebugAll(obj: SceneObject, enable: boolean): void {
    const c = obj.getComponent("Physics.ColliderComponent") as ColliderComponent | null
    if (c) c.debugDrawEnabled = enable
    const b = obj.getComponent("Physics.BodyComponent") as ColliderComponent | null
    if (b) b.debugDrawEnabled = enable
    for (let i = 0; i < obj.getChildrenCount(); i++) {
      this.setColliderDebugAll(obj.getChild(i), enable)
    }
  }
}
