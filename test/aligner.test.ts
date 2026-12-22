import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normaliseWord, ScriptAligner, tokenise } from '../src/aligner.ts'
import { Transcript } from '../src/transcript.ts'

const SCRIPT = `Hello everyone and welcome back to my channel. Today I want to show you
three simple tricks that will make your videos look professional without spending
any money. The first trick is about light. Stand in front of a window and let the
sun do the work. The second trick is about sound. Record in a small room with
curtains and keep the phone close to your mouth. The third trick is about energy.
Smile before you press record because people can hear it in your voice. If this
helped you please subscribe and share it with a friend who makes videos too.`

/** Feeds the words one at a time, the way interim results arrive. */
function speak(aligner: ScriptAligner, text: string, heard = ''): string {
  for (const word of text.split(/\s+/)) {
    heard = `${heard} ${word}`.trim()
    aligner.update(heard)
  }
  return heard
}
const nextWord = (a: ScriptAligner, script: string) => {
  const t = a.tokens[a.position]
  return t == null ? '<end>' : script.slice(t.start, t.end)
}

test('reads straight through and never lags or leads by more than two words', () => {
  const a = new ScriptAligner(SCRIPT)
  let heard = ''
  SCRIPT.split(/\s+/).forEach((word, i) => {
    heard += ` ${word}`
    a.update(heard)
    assert.ok(Math.abs(a.position - (i + 1)) <= 2, `word ${i} "${word}": at ${a.position}`)
  })
  assert.equal(a.position, a.tokens.length)
})

test('tolerates misheard words', () => {
  const a = new ScriptAligner(SCRIPT)
  speak(a, 'hallo every one and welcome bag to my chanel today i wanna show you tree simple tricks')
  assert.equal(nextWord(a, SCRIPT), 'that')
})

test('holds still during an ad-lib, even one using script words', () => {
  const a = new ScriptAligner(SCRIPT)
  const heard = speak(a, 'Hello everyone and welcome back to my channel')
  const before = a.position
  const after = speak(a, 'oh sorry my dog is barking again he loves the window you know people', heard)
  assert.ok(a.position - before <= 2, `drifted ${a.position - before}`)
  speak(a, 'Today I want to show you three', after)
  assert.equal(nextWord(a, SCRIPT), 'simple')
})

test('repeated phrases resolve to the nearest one', () => {
  const a = new ScriptAligner(SCRIPT)
  speak(a, SCRIPT.slice(0, SCRIPT.indexOf('light.')))
  assert.equal(nextWord(a, SCRIPT), 'light')
})

test('follows a skipped sentence', () => {
  const a = new ScriptAligner(SCRIPT)
  const heard = speak(a, SCRIPT.slice(0, SCRIPT.indexOf('Stand in')))
  speak(a, 'The second trick is about sound record in a small', heard)
  assert.equal(nextWord(a, SCRIPT), 'room')
})

test('follows a jump far ahead and a restart from the top', () => {
  const a = new ScriptAligner(SCRIPT)
  let heard = speak(a, 'Hello everyone and welcome back')
  heard = speak(a, 'if this helped you please subscribe and share it with', heard)
  assert.equal(nextWord(a, SCRIPT), 'a')
  speak(a, 'hello everyone and welcome back to my channel today', heard)
  assert.equal(nextWord(a, SCRIPT), 'I')
})

test('re-reading a line goes back to it', () => {
  const a = new ScriptAligner(SCRIPT)
  const heard = speak(a, SCRIPT.slice(0, SCRIPT.indexOf('The second')))
  speak(a, 'the first trick is about light stand in front of a window', heard)
  assert.equal(nextWord(a, SCRIPT), 'and')
})

test('a repeated interim result is not new evidence', () => {
  const a = new ScriptAligner(SCRIPT)
  for (let i = 0; i < 10; i++) a.update('please subscribe and share it with a friend')
  assert.equal(a.position, 0)
})

test('Hindi script follows romanised and mixed transcripts', () => {
  const script = 'नमस्ते दोस्तों आज हम एक नया वीडियो बना रहे हैं और यह बहुत आसान है'
  const a = new ScriptAligner(script)
  speak(a, 'namaste doston aaj hum ek naya video bana rahe')
  assert.equal(nextWord(a, script), 'हैं')
})

test('romanised Hinglish script follows a Devanagari transcript', () => {
  const script = 'Hello doston aaj hum camera ke baare mein baat karenge so please subscribe karo'
  const a = new ScriptAligner(script)
  speak(a, 'हेलो दोस्तों आज हम कैमरा के बारे में बात करेंगे')
  assert.equal(nextWord(a, script), 'so')
})

test('Bengali script follows a Bengali transcript', () => {
  const script = 'নমস্কার বন্ধুরা আজ আমি তোমাদের একটা নতুন জিনিস দেখাবো যেটা খুব সহজ'
  const a = new ScriptAligner(script)
  speak(a, 'নমস্কার বন্ধুরা আজ আমি তোমাদের একটা নতুন')
  assert.equal(nextWord(a, script), 'জিনিস')
})

test('other scripts tokenise', () => {
  assert.equal(tokenise('今天天气很好').length, 6)
  assert.equal(tokenise("don't stop").length, 2)
  assert.equal(normaliseWord('Café'), 'cafe')
  assert.ok(tokenise('مرحبا بالعالم').length === 2)
})

test('empty script and transcript are harmless', () => {
  assert.equal(new ScriptAligner('').update('hello there'), 0)
  assert.equal(new ScriptAligner(SCRIPT).update(''), 0)
})

/** A long script of varied made-up words, the same on every run. */
function longScript(words: number): string[] {
  const syllables = ['ka', 'lo', 'mi', 'ter', 'sun', 'pa', 'ven', 'dor', 'li', 'gra', 'bo', 'net']
  let seed = 7
  const next = () => (seed = (seed * 48271) % 2147483647)
  return Array.from({ length: words }, () =>
    Array.from({ length: 1 + (next() % 3) }, () => syllables[next() % syllables.length]).join(''),
  )
}

/** Speaks through the same rolling transcript that the app uses. */
function speakRolling(a: ScriptAligner, transcript: Transcript, words: string[]): void {
  for (const word of words) {
    a.update(transcript.with(word), transcript.droppedWords)
    transcript.settle(`${word} `)
    a.update(transcript.with(''), transcript.droppedWords)
  }
}

test('scrolling back by hand is not undone by words heard earlier', () => {
  const a = new ScriptAligner(SCRIPT)
  const heard = speak(a, SCRIPT.split(/\s+/).slice(0, 40).join(' '))
  a.seek(20)
  a.update(heard)
  assert.equal(a.position, 20)
  speak(a, SCRIPT.split(/\s+/).slice(20, 26).join(' '), heard)
  assert.equal(a.position, 26)
})

for (const jump of [-1000, -300, 300, 1000]) {
  test(`follows a jump of ${jump} words late in a long take`, () => {
    const words = longScript(3000)
    const a = new ScriptAligner(words.join(' '))
    const transcript = new Transcript()
    a.seek(1200)
    speakRolling(a, transcript, words.slice(1200, 1500))
    assert.equal(a.position, 1500)
    speakRolling(a, transcript, words.slice(1500 + jump, 1500 + jump + 15))
    assert.equal(a.position, 1500 + jump + 15)
  })
}

test('a second take from the top is followed', () => {
  const words = longScript(400)
  const a = new ScriptAligner(words.join(' '))
  speakRolling(a, new Transcript(), words)
  a.beginTake()
  speakRolling(a, new Transcript(), words.slice(0, 12))
  assert.equal(a.position, 12)
})

test('updates stay fast with a long script', () => {
  const words = longScript(3000)
  const a = new ScriptAligner(words.join(' '))
  const started = performance.now()
  for (let i = 0; i < 50; i++) a.update(`totally unrelated talking about number ${i} zebra quiz foxes jump`)
  assert.ok((performance.now() - started) / 50 < 40)
})
