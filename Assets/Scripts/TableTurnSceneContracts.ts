/**
 * TableTurnSceneContracts
 *
 * Owns: constants and shared types only. Seat names and order, the per-seat
 * pose table, authored root / interactable names, asset paths, timing limits
 * and the fixed (non-Inspector) colours.
 * Expects: no @inputs. Not a component.
 * Must not: touch the scene, hold state, or construct engine objects at module
 * load (poses and colours are plain numbers so TableTurnState stays scene-free).
 */

export type TimerState = "normal" | "amber" | "red" | "paused"
export type Phase = "setup" | "playing"

export interface Vec3Cm {
  x: number
  y: number
  z: number
}

/** r, g, b, a in 0..1. */
export type Rgba = [number, number, number, number]

export interface SeatPose {
  seat: number
  name: string
  /** Grounded (base origin) world pose of the glow strip for this seat. */
  glowPositionCm: Vec3Cm
  glowYawDeg: number
  tagRoot: string
  /** Centre of the seat tag, world cm. The time-up chime plays from here. */
  tagPositionCm: Vec3Cm
  timerPositionCm: Vec3Cm
  timerYawDeg: number
}

// ---- Invariants (four seats, clockwise seen from above: Me, Ava, Ben, Cal) ----

export const SEAT_COUNT = 4
export const SEAT_NAMES: string[] = ["Me", "Ava", "Ben", "Cal"]

export const TURN_LENGTH_MIN_SEC = 30
export const TURN_LENGTH_MAX_SEC = 180
export const TURN_LENGTH_STEP_SEC = 15
export const TURN_LENGTH_DEFAULT_SEC = 60
export const AMBER_THRESHOLD_DEFAULT_SEC = 10
export const SEAT_SELECT_DEFAULT_SEC = 5
export const ROUND_FLASH_DEFAULT_SEC = 2

// ---- Layout frame: WORLD cm, wearer eyes at the origin facing -Z ----

export const FLOOR_Y_CM = -120
export const TABLE_TOP_Y_CM = -45

export const SEAT_POSES: SeatPose[] = [
  {
    seat: 0,
    name: "Me",
    glowPositionCm: { x: 0, y: -45, z: -28.5 },
    glowYawDeg: 0,
    tagRoot: "SeatTagMe",
    tagPositionCm: { x: -26, y: -40.5, z: -29 },
    timerPositionCm: { x: -26, y: -25, z: -29 },
    timerYawDeg: 40
  },
  {
    seat: 1,
    name: "Ava",
    glowPositionCm: { x: -41.5, y: -45, z: -70 },
    glowYawDeg: 90,
    tagRoot: "SeatTagAva",
    tagPositionCm: { x: -41, y: -40.5, z: -70 },
    timerPositionCm: { x: -41, y: -25, z: -70 },
    timerYawDeg: 30
  },
  {
    seat: 2,
    name: "Ben",
    glowPositionCm: { x: 0, y: -45, z: -111.5 },
    glowYawDeg: 0,
    tagRoot: "SeatTagBen",
    tagPositionCm: { x: 0, y: -39.5, z: -111 },
    timerPositionCm: { x: 0, y: -23, z: -111 },
    timerYawDeg: 0
  },
  {
    seat: 3,
    name: "Cal",
    glowPositionCm: { x: 41.5, y: -45, z: -70 },
    glowYawDeg: 90,
    tagRoot: "SeatTagCal",
    tagPositionCm: { x: 41, y: -40.5, z: -70 },
    timerPositionCm: { x: 41, y: -25, z: -70 },
    timerYawDeg: -30
  }
]

// ---- Mesh sizes (aabb_cm from the mesh step; all four match target_size_cm) ----
// All four GLBs are grounded (min-Y = 0), so the visual centre sits half the
// height above the mesh origin.

export const CARD_TABLE_SIZE_CM: Vec3Cm = { x: 90, y: 75, z: 90 }
export const SEAT_GLOW_SIZE_CM: Vec3Cm = { x: 80, y: 0.5, z: 5 }
export const TIMER_RING_SIZE_CM: Vec3Cm = { x: 12, y: 12, z: 1 }
export const ROUND_DISC_SIZE_CM: Vec3Cm = { x: 8, y: 8, z: 0.8 }
export const TIMER_RING_CENTER_OFFSET_CM: Vec3Cm = { x: 0, y: 6, z: 0 }
export const ROUND_DISC_CENTER_OFFSET_CM: Vec3Cm = { x: 0, y: 4, z: 0 }

// ---- Fixed colours (light tones only: the display is additive) ----

export const TIMER_NORMAL_COLOR: Rgba = [1.0, 0.96, 0.88, 1.0]
export const TIMER_PAUSED_COLOR: Rgba = [0.55, 0.6, 0.66, 1.0]
// The disc is the label's backing: it must stay clearly darker than the warm-white text in
// both states, or the text disappears into it.
export const ROUND_DISC_DIM_COLOR: Rgba = [0.2, 0.18, 0.15, 1.0]
export const ROUND_DISC_BRIGHT_COLOR: Rgba = [0.62, 0.47, 0.2, 1.0]

// ---- Amber pulse on the timer ring mesh ----

export const AMBER_PULSE_AMPLITUDE = 0.06
export const AMBER_PULSE_HZ = 1.2

// ---- Authored scene names (created by the bootstrap, never by scripts) ----

export const ROOT_NAMES = {
  main: "TableTurnRoot",
  cardTable: "CardTable",
  seatGlow: "SeatGlow",
  timerRingRoot: "TimerRingRoot",
  roundDiscRoot: "RoundDiscRoot",
  controlStripRoot: "ControlStripRoot",
  setupPanelRoot: "SetupPanelRoot",
  seatAudioAnchor: "SeatAudioAnchor",
  seatTags: ["SeatTagMe", "SeatTagAva", "SeatTagBen", "SeatTagCal"]
}

export const INTERACTABLE_NAMES = {
  startGame: "BtnStartGame",
  turnLengthSlider: "TurnLengthSlider",
  undo: "BtnUndo",
  minusOne: "BtnMinusOne",
  plusOne: "BtnPlusOne",
  nextTurn: "BtnNextTurn",
  timerRingTarget: "TimerRingTarget"
}

// ---- Asset paths (project relative; wired to Main's @inputs by the bootstrap) ----

export const ASSET_PATHS = {
  cardTable: "Assets/GeneratedMeshes/CardTable.glb",
  seatGlowStrip: "Assets/GeneratedMeshes/SeatGlowStrip.glb",
  timerRing: "Assets/GeneratedMeshes/TimerRing.glb",
  roundDisc: "Assets/GeneratedMeshes/RoundDisc.glb",
  timeUpChime: "Assets/GeneratedSFX/TimeUpChime.wav",
  roundTick: "Assets/GeneratedSFX/RoundTick.wav",
  scorePop: "Assets/GeneratedSFX/ScorePop.wav"
}
