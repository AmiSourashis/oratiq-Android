import ScriptAudio from '../modules/script-audio'
import type { Language } from './languages'
import { Transcript } from './transcript'

export type EngineName = 'phone' | 'cloud'

export type SpeechCallbacks = {
  /**
   * What was heard recently, including words that may still be revised, and
   * how many earlier words are left out.
   */
  onTranscript(text: string, droppedWords: number): void
  onError(message: string): void
}

type SpeechSession = { stop(): void }

// Development only. A key in a released app can be extracted, so production
// needs a small server that hands out Soniox temporary keys.
const SONIOX_KEY = __DEV__ ? process.env.EXPO_PUBLIC_SONIOX_API_KEY : undefined

export function engineProblem(engine: EngineName): string | null {
  if (engine === 'cloud') {
    return SONIOX_KEY ? null : 'Add EXPO_PUBLIC_SONIOX_API_KEY to .env.local to use cloud speech.'
  }
  return ScriptAudio.isSystemSpeechAvailable()
    ? null
    : 'This phone has no built-in speech service that the app can use (Android 13 or newer is needed).'
}

/** Attach before recording starts, so that the first words are not missed. */
export function startSpeech(
  engine: EngineName,
  language: Language,
  script: string,
  callbacks: SpeechCallbacks,
): SpeechSession {
  return engine === 'cloud'
    ? startSoniox(language, script, callbacks)
    : startPhone(language, script, callbacks)
}

/** Unusual words from the script, which recognisers can listen out for. */
function scriptHints(script: string): string[] {
  const words = script.match(/[\p{L}\p{M}\p{N}]{5,}/gu) ?? []
  return [...new Set(words)].slice(0, 100)
}

function startPhone(language: Language, script: string, callbacks: SpeechCallbacks): SpeechSession {
  const transcript = new Transcript()
  const subscriptions = [
    ScriptAudio.addListener('onTranscript', ({ text, isFinal }) => {
      callbacks.onTranscript(transcript.with(text), transcript.droppedWords)
      if (isFinal) transcript.settle(`${text} `)
    }),
    ScriptAudio.addListener('onSpeechError', ({ message }) => callbacks.onError(message)),
  ]
  const stop = () => {
    ScriptAudio.stop()
    subscriptions.forEach((s) => s.remove())
  }
  try {
    ScriptAudio.startSystemSpeech(language.locale, scriptHints(script))
  } catch (error) {
    stop()
    throw error
  }
  return { stop }
}

type SonioxResponse = {
  tokens?: { text: string; is_final: boolean }[]
  error_code?: number
  error_message?: string
}

const SONIOX_URL = 'wss://stt-rt.soniox.com/transcribe-websocket'
const MAX_WAITING_CHUNKS = 250
const RECONNECTS_BEFORE_NOTICE = 5
const OFFLINE_NOTICE =
  'Speech lost its connection. Scroll by hand for now; following resumes when it returns.'

function startSoniox(language: Language, script: string, callbacks: SpeechCallbacks): SpeechSession {
  if (!SONIOX_KEY) throw new Error('No Soniox key is set.')
  const key = SONIOX_KEY
  const transcript = new Transcript()
  const waiting: Uint8Array[] = []
  let socket: WebSocket | null = null
  let ready = false
  let stopped = false
  let reconnects = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  const fail = (message: string) => {
    stop()
    callbacks.onError(message)
  }

  const connect = () => {
    const ws = new WebSocket(SONIOX_URL, ['soniox-api-key', key])
    socket = ws
    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          model: 'stt-rt-v6',
          audio_format: 'pcm_s16le',
          sample_rate: 16000,
          num_channels: 1,
          language_hints: language.hints,
          // The limit is about 10,000 characters.
          context: { text: script.slice(0, 8000) },
        }),
      )
      ready = true
      waiting.splice(0).forEach((pcm) => ws.send(pcm))
    }
    ws.onmessage = ({ data }) => {
      const response = JSON.parse(String(data)) as SonioxResponse
      if (response.error_code != null) {
        const permanent = response.error_code >= 400 && response.error_code < 500 && response.error_code !== 408
        if (permanent) fail(`Cloud speech: ${response.error_message ?? response.error_code}`)
        return
      }
      const tokens = (response.tokens ?? []).filter((t) => !/^<\w+>$/.test(t.text))
      if (tokens.length === 0) return
      reconnects = 0
      transcript.settle(tokens.filter((t) => t.is_final).map((t) => t.text).join(''))
      callbacks.onTranscript(
        transcript.with(tokens.filter((t) => !t.is_final).map((t) => t.text).join('')),
        transcript.droppedWords,
      )
    }
    ws.onclose = () => {
      if (stopped || socket !== ws) return
      ready = false
      reconnects += 1
      if (reconnects === RECONNECTS_BEFORE_NOTICE) callbacks.onError(OFFLINE_NOTICE)
      retryTimer = setTimeout(connect, Math.min(300 * reconnects, 3000))
    }
  }

  const audio = ScriptAudio.addListener('onAudio', ({ pcm }) => {
    if (ready && socket != null) {
      socket.send(pcm)
      return
    }
    waiting.push(pcm)
    if (waiting.length > MAX_WAITING_CHUNKS) waiting.shift()
  })

  const stop = () => {
    if (stopped) return
    stopped = true
    clearTimeout(retryTimer)
    ScriptAudio.stop()
    audio.remove()
    if (ready) socket?.send('')
    socket?.close()
  }

  ScriptAudio.startPcm()
  connect()
  return { stop }
}
