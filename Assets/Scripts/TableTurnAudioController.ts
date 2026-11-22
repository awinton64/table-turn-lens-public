/**
 * TableTurnAudioController
 *
 * Owns the three sound effects of the four-seat turn tracker:
 *   - ScorePop  (0.12 s): non-spatial, input-reactive, played on a score change.
 *   - RoundTick (0.1 s):  non-spatial, input-reactive, played on a round change.
 *   - TimeUpChime (0.7 s, mono): SPATIAL, played from the active seat's world
 *     position so the wearer hears which side of the table ran out of time.
 *
 * This is a plain class, not a component. It has no @input of its own: every
 * ref it uses (the seat audio anchor, the sfx host object, and the three audio
 * tracks) comes from TableTurnMain's @inputs and is handed in through the
 * constructor. Main constructs it from its own onAwake, so the constructor only
 * makes engine calls (getComponent / createComponent) on the SceneObjects it is
 * given and never calls into another script.
 *
 * This file must NOT:
 *   - requireAsset anything (tracks are wired on Main),
 *   - create SceneObjects (it only adds AudioComponents to objects it is handed),
 *   - loop any sound (there is no music in this Lens; every cue plays once),
 *   - touch UI.
 */

export interface TableTurnAudioRefs {
  /** Authored empty object at scene root (local == world); may already carry an AudioComponent. */
  seatAudioAnchor: SceneObject
  /** Main's own SceneObject; hosts the two non-spatial AudioComponents. */
  sfxHost: SceneObject
  timeUpChimeTrack: AudioTrackAsset | null
  roundTickTrack: AudioTrackAsset | null
  scorePopTrack: AudioTrackAsset | null
}

const LOG_TAG = "[TableTurnAudio] "

const CHIME_VOLUME = 1.0
const POP_VOLUME = 0.8
const TICK_VOLUME = 0.6

/** True when a ref is undefined, null, or a destroyed / unwired native handle. */
function isMissing(ref: any): boolean {
  if (ref === undefined || ref === null) {
    return true
  }
  try {
    if (typeof ref.isNull === "function" && ref.isNull()) {
      return true
    }
  } catch (e) {
    return true
  }
  return false
}

export class TableTurnAudioController {
  private seatAudioAnchor: SceneObject | null = null
  private chimeAudio: AudioComponent | null = null
  private popAudio: AudioComponent | null = null
  private tickAudio: AudioComponent | null = null

  constructor(refs: TableTurnAudioRefs) {
    const missing: string[] = []

    if (isMissing(refs)) {
      print(LOG_TAG + "no refs supplied; all sounds are silent")
      return
    }

    // TimeUpChime: spatial, lives on the seat audio anchor.
    try {
      const anchorMissing = isMissing(refs.seatAudioAnchor)
      const trackMissing = isMissing(refs.timeUpChimeTrack)
      if (anchorMissing) {
        missing.push("seatAudioAnchor")
      }
      if (trackMissing) {
        missing.push("timeUpChimeTrack")
      }
      if (!anchorMissing && !trackMissing) {
        const anchor = refs.seatAudioAnchor
        let audio = anchor.getComponent("Component.AudioComponent") as AudioComponent
        if (isMissing(audio)) {
          audio = anchor.createComponent("Component.AudioComponent") as AudioComponent
        }
        if (isMissing(audio)) {
          missing.push("TimeUpChime AudioComponent")
        } else {
          audio.audioTrack = refs.timeUpChimeTrack
          audio.volume = CHIME_VOLUME
          this.applyLowLatency(audio, "TimeUpChime")
          try {
            audio.spatialAudio.enabled = true
          } catch (e) {
            print(LOG_TAG + "spatial setup failed for TimeUpChime, playing non-spatial: " + e)
          }
          this.seatAudioAnchor = anchor
          this.chimeAudio = audio
        }
      }
    } catch (e) {
      print(LOG_TAG + "TimeUpChime setup failed: " + e)
    }

    // ScorePop and RoundTick: non-spatial, live on the sfx host.
    const hostMissing = isMissing(refs.sfxHost)
    if (hostMissing) {
      missing.push("sfxHost")
    }
    if (isMissing(refs.scorePopTrack)) {
      missing.push("scorePopTrack")
    }
    if (isMissing(refs.roundTickTrack)) {
      missing.push("roundTickTrack")
    }
    if (!hostMissing) {
      this.popAudio = this.createFlatAudio(refs.sfxHost, refs.scorePopTrack, POP_VOLUME, "ScorePop")
      this.tickAudio = this.createFlatAudio(refs.sfxHost, refs.roundTickTrack, TICK_VOLUME, "RoundTick")
    }

    if (missing.length > 0) {
      print(LOG_TAG + "missing refs, affected sounds are silent: " + missing.join(", "))
    }
  }

  playScorePop(): void {
    this.playOnce(this.popAudio, "ScorePop")
  }

  playRoundTick(): void {
    this.playOnce(this.tickAudio, "RoundTick")
  }

  /** Moves seatAudioAnchor to worldPos (world position), then plays the chime once. */
  playTimeUpChime(worldPos: vec3): void {
    if (isMissing(this.chimeAudio)) {
      return
    }
    try {
      if (!isMissing(this.seatAudioAnchor) && worldPos !== undefined && worldPos !== null) {
        this.seatAudioAnchor.getTransform().setWorldPosition(worldPos)
      }
    } catch (e) {
      print(LOG_TAG + "could not move seat audio anchor: " + e)
    }
    this.playOnce(this.chimeAudio, "TimeUpChime")
  }

  /** Creates one non-spatial AudioComponent on host, or returns null when the track is unwired. */
  private createFlatAudio(
    host: SceneObject,
    track: AudioTrackAsset | null,
    volume: number,
    label: string
  ): AudioComponent | null {
    if (isMissing(track)) {
      return null
    }
    try {
      const audio = host.createComponent("Component.AudioComponent") as AudioComponent
      if (isMissing(audio)) {
        print(LOG_TAG + label + " AudioComponent could not be created")
        return null
      }
      audio.audioTrack = track
      audio.volume = volume
      this.applyLowLatency(audio, label)
      return audio
    } catch (e) {
      print(LOG_TAG + label + " setup failed: " + e)
      return null
    }
  }

  private applyLowLatency(audio: AudioComponent, label: string): void {
    try {
      audio.playbackMode = Audio.PlaybackMode.LowLatency
    } catch (e) {
      print(LOG_TAG + "could not set LowLatency on " + label + ": " + e)
    }
  }

  /** Restarts the cue if it is already sounding, then plays it exactly once. */
  private playOnce(audio: AudioComponent | null, label: string): void {
    if (isMissing(audio)) {
      return
    }
    try {
      if (isMissing(audio.audioTrack)) {
        return
      }
      if (audio.isPlaying()) {
        audio.stop(false)
      }
      audio.play(1)
    } catch (e) {
      print(LOG_TAG + label + " play failed: " + e)
    }
  }
}
