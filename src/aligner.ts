/**
 * Follows a known script from a noisy live transcript.
 *
 * The transcript keeps being revised by the recogniser, so every update looks
 * only at the last few heard words and asks: where in the script do these end?
 * Nearby, forward answers need little evidence. Far answers need a lot.
 */

export type ScriptToken = { key: string; skeleton: string; start: number; end: number }

/** Offsets shared by the Indic Unicode blocks, which all follow the ISCII layout. */
const INDIC_CONSONANTS: Record<number, string> = {
  0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'n',
  0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'n',
  0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n',
  0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n', 0x29: 'n',
  0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm',
  0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l', 0x33: 'l', 0x34: 'l',
  0x35: 'v', 0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h',
  0x58: 'k', 0x59: 'kh', 0x5a: 'g', 0x5b: 'j', 0x5c: 'r', 0x5d: 'rh', 0x5e: 'f', 0x5f: 'y',
}
const INDIC_VOWELS: Record<number, string> = {
  0x05: 'a', 0x06: 'a', 0x07: 'i', 0x08: 'i', 0x09: 'u', 0x0a: 'u', 0x0b: 'ri',
  0x0e: 'e', 0x0f: 'e', 0x10: 'ai', 0x12: 'o', 0x13: 'o', 0x14: 'au', 0x11: 'o', 0x0d: 'e',
  0x3e: 'a', 0x3f: 'i', 0x40: 'i', 0x41: 'u', 0x42: 'u', 0x43: 'ri', 0x45: 'e',
  0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au',
}
const VIRAMA = 0x4d
const NUKTA = 0x3c
const NASAL = new Set([0x01, 0x02])

/** Devanagari (0x0900) to Malayalam (0x0D7F). */
function isIndic(code: number): boolean {
  return code >= 0x0900 && code <= 0x0d7f
}

function romaniseIndic(word: string): string {
  const codes = Array.from(word, (c) => c.codePointAt(0) ?? 0)
  let out = ''
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i]!
    if (!isIndic(code)) {
      out += String.fromCodePoint(code)
      continue
    }
    const offset = code % 0x80
    const consonant = INDIC_CONSONANTS[offset]
    if (consonant != null) {
      out += consonant
      let next = codes[i + 1]
      if (next != null && isIndic(next) && next % 0x80 === NUKTA) next = codes[i + 2]
      const nextOffset = next != null && isIndic(next) ? next % 0x80 : -1
      const hasVowelSign = nextOffset >= 0x3e && nextOffset <= VIRAMA
      // The inherent vowel is normally silent at the end of a word.
      if (!hasVowelSign && next != null) out += 'a'
    } else if (NASAL.has(offset)) {
      out += 'n'
    } else if (offset >= 0x66 && offset <= 0x6f) {
      out += String(offset - 0x66)
    } else {
      out += INDIC_VOWELS[offset] ?? ''
    }
  }
  return out
}

export function normaliseWord(word: string): string {
  // NFKC would recompose Latin accents, so decompose and drop them instead.
  const folded = word.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  return romaniseIndic(folded.normalize('NFC'))
}

/** Consonant outline, so that spelling variants such as "nahi" / "naheen" agree. */
export function skeletonOf(key: string): string {
  if (!/^[a-z0-9]+$/.test(key)) return key
  return key
    .replace(/ph/g, 'f').replace(/ck|q/g, 'k').replace(/x/g, 'ks')
    .replace(/w/g, 'v').replace(/z/g, 'j').replace(/c(?!h)/g, 'k')
    .replace(/m(?=[bp])/g, 'n')
    .replace(/(?!^)[aeiouy]+/g, '').replace(/(?!^)h/g, '')
    .replace(/(.)\1+/g, '$1')
}

// Chinese, Japanese, Thai, Lao, Burmese and Khmer do not put spaces between words.
const UNSPACED = '\\u0e00-\\u0eff\\u1000-\\u109f\\u1780-\\u17ff\\u3040-\\u30ff\\u3400-\\u9fff'
const TOKEN = new RegExp(
  `[${UNSPACED}]\\p{M}*|(?:(?![${UNSPACED}])[\\p{L}\\p{N}])(?:(?![${UNSPACED}])[\\p{L}\\p{M}\\p{N}\\u200c\\u200d]|['’](?=\\p{L}))*`,
  'gu',
)

export function tokenise(text: string): ScriptToken[] {
  const tokens: ScriptToken[] = []
  for (const match of text.matchAll(TOKEN)) {
    const key = normaliseWord(match[0].replace(/['’\u200c\u200d]/g, ''))
    if (key.length === 0) continue
    tokens.push({
      key,
      skeleton: skeletonOf(key),
      start: match.index,
      end: match.index + match[0].length,
    })
  }
  return tokens
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        previous[j]! + 1,
        row[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
    }
    previous = row
  }
  return previous[b.length]!
}

/** 0 = different words, 1 = the same word. */
export function similarity(a: ScriptToken, b: ScriptToken): number {
  if (a.key === b.key) return 1
  const longest = Math.max(a.key.length, b.key.length)
  const shortest = Math.min(a.key.length, b.key.length)
  if (a.skeleton.length >= 2 && a.skeleton === b.skeleton) return 0.85
  if (shortest < 3 || shortest / longest < 0.5) return 0
  const ratio = 1 - editDistance(a.key, b.key) / longest
  return ratio >= 0.7 ? ratio : 0
}

type Candidate = { end: number; matches: number; score: number }

const TAIL_WORDS = 8
const LOOK_BEHIND = 25
const LOOK_AHEAD = 45
const GLOBAL_CONFIRMATIONS = 2
/** Lets a clear match win a whole-script search however far away it is. */
const MAX_FAR_PENALTY = 2

export class ScriptAligner {
  readonly tokens: ScriptToken[]
  /** Index of the next script word to be read. */
  position = 0
  private pendingJump: { end: number; heardCount: number; hits: number } | null = null
  private lastTail = ''
  private readonly similarityCache = new Map<string, Float32Array>()
  /** Words heard in this take, including those the caller has dropped. */
  private heardCount = 0
  /** Words up to this count were heard before the last manual scroll. */
  private ignoreBefore = 0

  constructor(script: string) {
    this.tokens = tokenise(script)
  }

  /** Call when a new speech session starts, because its word count restarts. */
  beginTake(): void {
    this.heardCount = 0
    this.ignoreBefore = 0
    this.pendingJump = null
    this.lastTail = ''
  }

  /** Used when the reader scrolls by hand. */
  seek(position: number): void {
    this.position = Math.max(0, Math.min(this.tokens.length, position))
    this.pendingJump = null
    this.lastTail = ''
    this.ignoreBefore = this.heardCount
  }

  /**
   * @param transcript what was heard in this take, or its most recent part
   * @param droppedWords how many earlier words the transcript leaves out
   * @returns the new position
   */
  update(transcript: string, droppedWords = 0): number {
    const heardTokens = tokenise(transcript)
    this.heardCount = droppedWords + heardTokens.length
    const tail = heardTokens.slice(Math.max(0, this.ignoreBefore - droppedWords)).slice(-TAIL_WORDS)
    const tailKey = tail.map((t) => t.key).join(' ')
    if (tail.length === 0 || tailKey === this.lastTail) return this.position
    this.lastTail = tailKey

    const near = this.search(
      tail,
      Math.max(0, this.position - LOOK_BEHIND),
      Math.min(this.tokens.length, this.position + LOOK_AHEAD),
    )
    if (near != null && near.matches >= this.requiredMatches(near.end - this.position)) {
      this.position = near.end
      this.pendingJump = null
      return this.position
    }

    this.considerFarJump(tail, this.heardCount)
    return this.position
  }

  /** How many matching words are needed to move by `distance` words. */
  private requiredMatches(distance: number): number {
    if (distance < 0) return 5
    if (distance <= 2) return 1
    if (distance <= 6) return 2
    if (distance <= 15) return 3
    return 4
  }

  private considerFarJump(tail: ScriptToken[], heardCount: number): void {
    if (tail.length < 5) return
    const far = this.search(tail, 0, this.tokens.length, MAX_FAR_PENALTY)
    if (far == null || far.matches < 5) return
    const pending = this.pendingJump
    if (pending == null || Math.abs(far.end - pending.end) > TAIL_WORDS) {
      this.pendingJump = { end: far.end, heardCount, hits: 1 }
      return
    }
    // A revision of the same words is not new evidence.
    if (heardCount <= pending.heardCount || far.end <= pending.end) return
    const hits = pending.hits + 1
    if (hits >= GLOBAL_CONFIRMATIONS) {
      this.position = far.end
      this.pendingJump = null
    } else {
      this.pendingJump = { end: far.end, heardCount, hits }
    }
  }

  /** Local alignment of the heard tail against script words [from, to). */
  private search(
    tail: ScriptToken[],
    from: number,
    to: number,
    maxPenalty = Infinity,
  ): Candidate | null {
    const width = to - from
    if (width <= 0) return null
    let scores = new Float32Array(width + 1)
    let matches = new Uint8Array(width + 1)
    let nextScores = new Float32Array(width + 1)
    let nextMatches = new Uint8Array(width + 1)
    let best: Candidate | null = null
    for (let i = 1; i <= tail.length; i++) {
      const similar = this.similarities(tail[i - 1]!)
      // Trailing words may be ad-libbed or misheard, but old evidence is worth less.
      const staleness = (tail.length - i) * 0.75
      for (let j = 1; j <= width; j++) {
        const same = similar[from + j - 1]!
        let score = scores[j - 1]! + (same > 0 ? 2 * same : -1)
        let matched = matches[j - 1]! + (same > 0 ? 1 : 0)
        if (scores[j]! - 1 > score) {
          score = scores[j]! - 1
          matched = matches[j]!
        }
        if (nextScores[j - 1]! - 1 > score) {
          score = nextScores[j - 1]! - 1
          matched = nextMatches[j - 1]!
        }
        nextScores[j] = score > 0 ? score : 0
        nextMatches[j] = score > 0 ? matched : 0

        if (same > 0) {
          const end = from + j
          const distance = end - this.position
          const penalty = distance >= 0 ? distance * 0.06 : 0.5 - distance * 0.12
          const total = score - staleness - Math.min(maxPenalty, penalty)
          if (total > 0 && (best == null || total > best.score)) {
            best = { end, matches: matched, score: total }
          }
        }
      }
      ;[scores, nextScores] = [nextScores, scores]
      ;[matches, nextMatches] = [nextMatches, matches]
    }
    return best
  }

  /** How alike a heard word is to every script word. Kept, as each word is looked up many times. */
  private similarities(heard: ScriptToken): Float32Array {
    const known = this.similarityCache.get(heard.key)
    if (known != null) return known
    const result = Float32Array.from(this.tokens, (token) => similarity(heard, token))
    if (this.similarityCache.size >= 200) this.similarityCache.clear()
    this.similarityCache.set(heard.key, result)
    return result
  }
}
