import { NativeModule, requireNativeModule } from 'expo'

type ScriptAudioEvents = {
  /** 16 kHz mono, 16-bit little-endian. Only after `startPcm()`. */
  onAudio(event: { pcm: Uint8Array }): void
  onTranscript(event: { text: string; isFinal: boolean }): void
  onSpeechError(event: { code: string; message: string }): void
  /** How much recorded sound has reached the app, about four times a second. */
  onStats(event: { seconds: number; level: number }): void
}

declare class ScriptAudioModule extends NativeModule<ScriptAudioEvents> {
  isSystemSpeechAvailable(): boolean
  /** iOS only. Android needs just the microphone permission. */
  requestSpeechPermission?(): Promise<boolean>
  /** iOS only. Off while recording, so that a buzz is never heard in the video. */
  setHapticsAllowed?(allowed: boolean): void
  startSystemSpeech(locale: string, hints: string[]): void
  startPcm(): void
  stop(): void
  /** Removes a temporary recording after it has been copied to the gallery. */
  deleteRecording(path: string): void
}

export default requireNativeModule<ScriptAudioModule>('ScriptAudio')
