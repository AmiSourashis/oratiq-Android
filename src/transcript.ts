import { tokenise } from './aligner.ts'

const MAX_WORDS = 160
const KEEP_WORDS = 80

/** Keeps recent finished text and joins the unfinished text to it. */
export class Transcript {
  /** Words removed from the front, so that callers can keep a running count. */
  droppedWords = 0
  private settled = ''

  settle(text: string): void {
    this.settled += text
    const tokens = tokenise(this.settled)
    if (tokens.length <= MAX_WORDS) return
    this.droppedWords += tokens.length - KEEP_WORDS
    this.settled = this.settled.slice(tokens[tokens.length - KEEP_WORDS]!.start)
  }

  with(unsettled: string): string {
    return this.settled + unsettled
  }
}
