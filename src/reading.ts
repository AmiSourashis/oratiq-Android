/** A calm pace for speaking to a camera. */
const WORDS_PER_MINUTE = 140

export function wordCount(script: string): number {
  return script.match(/[\p{L}\p{M}\p{N}'’]+/gu)?.length ?? 0
}

export function readingTime(words: number): string {
  const seconds = Math.round((words / WORDS_PER_MINUTE) * 60)
  if (seconds < 60) return `About ${Math.max(5, Math.round(seconds / 5) * 5)} sec`
  return `About ${Math.round(seconds / 60)} min`
}
