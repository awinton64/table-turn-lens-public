/**
 * TableTurnState.ts
 *
 * Owns: the single deterministic rules engine for the four-seat turn tracker
 * (phase, active seat, round, scores, turn timer, pause, seat selection window,
 * time-up chime counter) plus the pure text formatters derived from a snapshot.
 *
 * Expects no @inputs. This is a plain TypeScript class, not a component.
 *
 * Must not touch the scene: no SceneObjects, no engine types, no logging, no
 * clock reads, no globals. Time only advances through tick(dt), so tests can
 * drive it and read it back through snapshot().
 */

import {
  Phase,
  SEAT_COUNT,
  SEAT_NAMES,
  TimerState,
  TURN_LENGTH_MAX_SEC,
  TURN_LENGTH_MIN_SEC,
  TURN_LENGTH_STEP_SEC,
} from "./TableTurnSceneContracts"

export interface TableTurnConfig {
  turnLengthSec: number
  amberThresholdSec: number
  seatSelectSec: number
}

export interface TableTurnSnapshot {
  phase: Phase
  activeSeat: number
  selectedSeat: number | null
  round: number
  /** A copy, length 4. */
  scores: number[]
  turnLengthSec: number
  secondsLeft: number
  paused: boolean
  timerState: TimerState
  chimeCount: number
}

export interface TableTurnChange {
  /** Anything observable changed. */
  changed: boolean
  /** Round incremented by nextTurn wrapping to seat 0. */
  roundStarted: boolean
  /** secondsLeft crossed from >0 to 0 in this call. */
  timeUpReached: boolean
  /** Seat whose score changed in this call. */
  scoredSeat: number | null
}

const DEFAULT_TURN_LENGTH_SEC = 60

function noChange(): TableTurnChange {
  return { changed: false, roundStarted: false, timeUpReached: false, scoredSeat: null }
}

function isFiniteNumber(value: number): boolean {
  return typeof value === "number" && isFinite(value)
}

/** Clamp to 30..180 and snap to the nearest 15. NaN gives 60. */
export function clampTurnLength(seconds: number): number {
  if (typeof seconds !== "number" || isNaN(seconds)) {
    return DEFAULT_TURN_LENGTH_SEC
  }
  const bounded = Math.min(TURN_LENGTH_MAX_SEC, Math.max(TURN_LENGTH_MIN_SEC, seconds))
  const snapped = Math.round(bounded / TURN_LENGTH_STEP_SEC) * TURN_LENGTH_STEP_SEC
  return Math.min(TURN_LENGTH_MAX_SEC, Math.max(TURN_LENGTH_MIN_SEC, snapped))
}

function wholeSecondsLeft(s: TableTurnSnapshot): number {
  return Math.max(0, Math.ceil(s.secondsLeft))
}

/** "paused" | "time" | whole seconds left as a string, e.g. "60". */
export function ringText(s: TableTurnSnapshot): string {
  if (s.timerState === "paused") {
    return "paused"
  }
  if (s.timerState === "red") {
    return "time"
  }
  return "" + wholeSecondsLeft(s)
}

/** "paused" | "time" | "m:ss", e.g. "1:00", "0:24". */
export function clockText(s: TableTurnSnapshot): string {
  if (s.timerState === "paused") {
    return "paused"
  }
  if (s.timerState === "red") {
    return "time"
  }
  const total = wholeSecondsLeft(s)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return minutes + ":" + (seconds < 10 ? "0" : "") + seconds
}

/** "now: <SeatName> " + clockText(s), e.g. "now: Ava 0:24". */
export function nowChipText(s: TableTurnSnapshot): string {
  const name = SEAT_NAMES[s.activeSeat]
  return "now: " + (name !== undefined ? name : "") + " " + clockText(s)
}

export class TableTurnState {
  private readonly amberThresholdSec: number
  private readonly seatSelectSec: number

  private phase: Phase = "setup"
  private activeSeat: number = 0
  private selectedSeat: number | null = null
  private selectSecondsLeft: number = 0
  private round: number = 1
  private scores: number[] = []
  private turnLengthSec: number
  private secondsLeft: number
  private paused: boolean = false
  private chimeCount: number = 0
  /** True once this turn's time-up has fired. Re-armed when the timer restarts. */
  private timeUpFired: boolean = false

  constructor(config: TableTurnConfig) {
    this.amberThresholdSec = isFiniteNumber(config.amberThresholdSec) ? config.amberThresholdSec : 0
    this.seatSelectSec = isFiniteNumber(config.seatSelectSec) ? Math.max(0, config.seatSelectSec) : 0
    for (let i = 0; i < SEAT_COUNT; i++) {
      this.scores.push(0)
    }
    this.turnLengthSec = clampTurnLength(config.turnLengthSec)
    this.secondsLeft = this.turnLengthSec
  }

  /** Setup phase only. Clamps and snaps, and resets secondsLeft to the new length. */
  setTurnLength(seconds: number): TableTurnChange {
    const change = noChange()
    if (this.phase !== "setup") {
      return change
    }
    const next = clampTurnLength(seconds)
    if (next !== this.turnLengthSec || this.secondsLeft !== next) {
      change.changed = true
    }
    this.turnLengthSec = next
    this.secondsLeft = next
    return change
  }

  /** Only from setup. Scores stay at zero and roundStarted stays false. */
  start(): TableTurnChange {
    const change = noChange()
    if (this.phase !== "setup") {
      return change
    }
    this.phase = "playing"
    this.activeSeat = 0
    this.round = 1
    this.restartTimer()
    change.changed = true
    return change
  }

  /** Playing only. Advances the seat; wrapping to seat 0 starts a new round. */
  nextTurn(): TableTurnChange {
    const change = noChange()
    if (this.phase !== "playing") {
      return change
    }
    this.activeSeat = (this.activeSeat + 1) % SEAT_COUNT
    if (this.activeSeat === 0) {
      this.round++
      change.roundStarted = true
    }
    this.restartTimer()
    change.changed = true
    return change
  }

  /** Playing only. No-op at round 1 seat 0. Scores and chimeCount are untouched. */
  undo(): TableTurnChange {
    const change = noChange()
    if (this.phase !== "playing") {
      return change
    }
    if (this.round <= 1 && this.activeSeat === 0) {
      return change
    }
    const previous = this.activeSeat
    this.activeSeat = (this.activeSeat + SEAT_COUNT - 1) % SEAT_COUNT
    if (previous === 0) {
      this.round--
    }
    this.restartTimer()
    change.changed = true
    return change
  }

  /**
   * Playing only. Applies to the selected seat if set, else the active seat.
   * Scores may go negative. Does not clear or extend the selection.
   */
  addScore(delta: number): TableTurnChange {
    const change = noChange()
    if (this.phase !== "playing") {
      return change
    }
    if (!isFiniteNumber(delta) || delta === 0) {
      return change
    }
    const seat = this.selectedSeat !== null ? this.selectedSeat : this.activeSeat
    this.scores[seat] += delta
    change.changed = true
    change.scoredSeat = seat
    return change
  }

  /** Playing only, integer seat 0..3. Re-selecting restarts the window. */
  selectSeat(seat: number): TableTurnChange {
    const change = noChange()
    if (this.phase !== "playing") {
      return change
    }
    if (!isFiniteNumber(seat) || Math.floor(seat) !== seat || seat < 0 || seat >= SEAT_COUNT) {
      return change
    }
    this.selectedSeat = seat
    this.selectSecondsLeft = this.seatSelectSec
    change.changed = true
    return change
  }

  /** Playing only. Ignored once the timer has run out. */
  togglePause(): TableTurnChange {
    const change = noChange()
    if (this.phase !== "playing") {
      return change
    }
    if (this.secondsLeft <= 0) {
      return change
    }
    this.paused = !this.paused
    change.changed = true
    return change
  }

  /**
   * No-op in setup, or when dt is not finite or not positive. The selection
   * window counts down regardless of pause. The timer counts down only while
   * not paused, clamps at 0, and never passes the turn by itself.
   */
  tick(dt: number): TableTurnChange {
    const change = noChange()
    if (this.phase !== "playing") {
      return change
    }
    if (!isFiniteNumber(dt) || dt <= 0) {
      return change
    }

    if (this.selectedSeat !== null) {
      this.selectSecondsLeft -= dt
      if (this.selectSecondsLeft <= 0) {
        this.selectSecondsLeft = 0
        this.selectedSeat = null
        change.changed = true
      }
    }

    if (!this.paused && this.secondsLeft > 0) {
      this.secondsLeft -= dt
      if (this.secondsLeft <= 0) {
        this.secondsLeft = 0
        if (!this.timeUpFired) {
          this.timeUpFired = true
          this.chimeCount++
          change.timeUpReached = true
        }
      }
      change.changed = true
    }

    return change
  }

  snapshot(): TableTurnSnapshot {
    return {
      phase: this.phase,
      activeSeat: this.activeSeat,
      selectedSeat: this.selectedSeat,
      round: this.round,
      scores: this.scores.slice(),
      turnLengthSec: this.turnLengthSec,
      secondsLeft: this.secondsLeft,
      paused: this.paused,
      timerState: this.deriveTimerState(),
      chimeCount: this.chimeCount,
    }
  }

  /** Full-length timer, unpaused, selection cleared, time-up re-armed. */
  private restartTimer(): void {
    this.secondsLeft = this.turnLengthSec
    this.paused = false
    this.selectedSeat = null
    this.selectSecondsLeft = 0
    this.timeUpFired = false
  }

  /** Derived on every read so it can never go stale. */
  private deriveTimerState(): TimerState {
    if (this.phase !== "playing") {
      return "normal"
    }
    if (this.paused) {
      return "paused"
    }
    if (this.secondsLeft <= 0) {
      return "red"
    }
    if (this.secondsLeft <= this.amberThresholdSec) {
      return "amber"
    }
    return "normal"
  }
}
