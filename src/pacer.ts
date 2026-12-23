/**
 * Hides the delay of speech recognition.
 *
 * Results describe words spoken a moment ago. Between results this moves on at
 * the reader's own pace, but only a few words, and only while there is sound.
 * If the reader goes off script, it soon returns to the first unread word and
 * waits there.
 */

/** From saying a word to the recogniser reporting it. Measured on a Galaxy S23+. */
const DELAY_SECONDS = 0.95
const MAX_LEAD = 4
const USUAL_PACE = 2.3
const MIN_PACE = 1
const MAX_PACE = 4.5
const PACE_WINDOW_MS = 5000
const SILENCE_MS = 500
const MAX_QUIET_LEVEL = 0.04
/** Sound must be this much louder than the background to count as speech. */
const SPEECH_RATIO = 1.8
const MIN_SPEECH_LEVEL = 0.006
/** Without progress for this long, the reader is not reading the script. */
const STALE_MS = 1500
/** New words without any sound for this long: the voice is too soft to detect. */
const UNHEARD_MS = 1500
const UNHEARD_HOLD_MS = 800

export class Pacer {
  private readonly wordCount: number
  private shown = 0
  private results: { position: number; at: number }[] = []
  private lastSoundAt = -Infinity
  /** When the reader last started speaking again after a pause. */
  private resumedAt = -Infinity
  /** For soft voices: new words show that the reader is speaking. */
  private speakingUntil = -Infinity
  private quietLevel = 0.02

  constructor(wordCount: number) {
    this.wordCount = wordCount
  }

  get position(): number {
    return this.shown
  }

  /** The reader scrolled by hand, or a new take began. */
  seek(position: number): void {
    this.shown = position
    this.results = []
  }

  /** The recogniser placed the reader at `position`. */
  confirm(position: number, now: number): void {
    const last = this.results.at(-1)
    if (last?.position === position) return
    if (last != null && position > last.position && now - this.lastSoundAt > UNHEARD_MS) {
      if (now > this.speakingUntil) this.resumedAt = now - DELAY_SECONDS * 1000
      this.speakingUntil = now + UNHEARD_HOLD_MS
    }
    if (last != null && position < last.position && last.position - position <= MAX_LEAD) {
      // The recogniser revised its last words. The reader did not go back.
      last.position = position
      return
    }
    const jumped = last != null && (position < last.position || position - last.position > 12)
    if (jumped) this.results = []
    this.results.push({ position, at: now })
    this.results = this.results.filter((r) => now - r.at <= PACE_WINDOW_MS)
    // Small overshoots wait for the reader to catch up, rather than flicker back.
    const overshoot = this.shown - position
    if (overshoot < 0 || overshoot > MAX_LEAD || jumped) this.shown = position
  }

  /** @param level loudness of the last moment, 0..1 */
  sound(level: number, now: number): void {
    // Follow the room's background noise: down at once, up slowly. The limit
    // stops long, steady speech from being taken for noise.
    this.quietLevel = Math.min(level, this.quietLevel * 1.02 + 0.0001, MAX_QUIET_LEVEL)
    if (level <= Math.max(MIN_SPEECH_LEVEL, this.quietLevel * SPEECH_RATIO)) return
    if (now - this.lastSoundAt > SILENCE_MS) this.resumedAt = now
    this.lastSoundAt = now
  }

  /** Call often. Returns the word to show as next. */
  tick(now: number): number {
    const last = this.results.at(-1)
    if (last == null) return this.shown
    if (now - Math.max(last.at, this.resumedAt) > STALE_MS) {
      this.shown = Math.min(this.shown, last.position)
      return this.shown
    }
    if (now - this.lastSoundAt > SILENCE_MS && now > this.speakingUntil) return this.shown
    // A pause does not count as reading time.
    const elapsed = Math.min((now - last.at) / 1000 + DELAY_SECONDS, (now - this.resumedAt) / 1000)
    const lead = Math.min(MAX_LEAD, Math.floor(this.pace() * elapsed))
    this.shown = Math.min(this.wordCount, Math.max(this.shown, last.position + lead))
    return this.shown
  }

  /** Words per second. */
  private pace(): number {
    const first = this.results[0]
    const last = this.results.at(-1)
    if (first == null || last == null) return USUAL_PACE
    const seconds = (last.at - first.at) / 1000
    if (seconds < 1.5) return USUAL_PACE
    return Math.min(MAX_PACE, Math.max(MIN_PACE, (last.position - first.position) / seconds))
  }
}
