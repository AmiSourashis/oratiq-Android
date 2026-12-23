package expo.modules.scriptaudio

import android.media.AudioFormat
import android.os.Build
import android.speech.SpeechRecognizer
import com.margelo.nitro.camera.public.AudioTap
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.nio.ByteBuffer

/** Receives a copy of the sound being recorded and passes it to a speech engine. */
class ScriptAudioModule : Module(), AudioTap.Listener {
  @Volatile private var system: SystemRecognizer? = null
  @Volatile private var sendPcm = false

  // Audio thread only.
  private var resampler: Resampler? = null
  private var format = 0 to 0
  private var bytesSinceStats = 0
  private var totalBytes = 0L
  private var loudest = 0f

  override fun definition() = ModuleDefinition {
    Name("ScriptAudio")

    Events("onAudio", "onTranscript", "onSpeechError", "onStats")

    Function("isSystemSpeechAvailable") {
      val context = appContext.reactContext
      context != null &&
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        SpeechRecognizer.isRecognitionAvailable(context)
    }

    Function("startSystemSpeech") { locale: String, hints: List<String> ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
        throw CodedException("ERR_UNSUPPORTED", "The phone's own speech service needs Android 13 or newer.", null)
      }
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      stop()
      system = SystemRecognizer(
        context,
        locale,
        hints,
        onTranscript = { text, isFinal ->
          sendEvent("onTranscript", mapOf("text" to text, "isFinal" to isFinal))
        },
        onError = { code, message ->
          sendEvent("onSpeechError", mapOf("code" to code, "message" to message))
        },
      ).also { it.start() }
      AudioTap.listener = this@ScriptAudioModule
    }

    Function("startPcm") {
      stop()
      sendPcm = true
      AudioTap.listener = this@ScriptAudioModule
    }

    Function("stop") { stop() }

    Function("deleteRecording") { path: String ->
      val cache = appContext.reactContext?.cacheDir?.canonicalFile
      val file = File(path.removePrefix("file://")).canonicalFile
      if (cache != null && file.startsWith(cache)) file.delete()
      Unit
    }

    OnDestroy { stop() }
  }

  private fun stop() {
    if (AudioTap.listener === this) AudioTap.listener = null
    sendPcm = false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) system?.stop()
    system = null
  }

  override fun onAudioStart(sampleRate: Int, channels: Int) {
    format = sampleRate to channels
    resampler = Resampler(sampleRate, channels)
    totalBytes = 0
  }

  override fun onAudio(buffer: ByteBuffer, sampleRate: Int, channels: Int, encoding: Int) {
    if (encoding != AudioFormat.ENCODING_PCM_16BIT) return
    // The tap may be attached after the recorder was configured.
    if (resampler == null || format != sampleRate to channels) onAudioStart(sampleRate, channels)
    val converter = resampler ?: return
    val pcm = converter.process(buffer)
    if (pcm.isEmpty()) return

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) system?.feed(pcm)
    if (sendPcm) sendEvent("onAudio", mapOf("pcm" to pcm))

    totalBytes += pcm.size
    bytesSinceStats += pcm.size
    loudest = maxOf(loudest, converter.peak)
    if (bytesSinceStats >= BYTES_PER_SECOND / 4) {
      sendEvent("onStats", mapOf("seconds" to totalBytes.toDouble() / BYTES_PER_SECOND, "level" to loudest))
      bytesSinceStats = 0
      loudest = 0f
    }
  }

  private companion object {
    const val BYTES_PER_SECOND = Resampler.TARGET_RATE * 2
  }
}
