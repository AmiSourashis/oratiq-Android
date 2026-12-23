package expo.modules.scriptaudio

import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log
import androidx.annotation.RequiresApi
import java.io.IOException
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/**
 * Runs the phone's own speech recogniser on audio that we supply, so it never
 * competes with the video recorder for the microphone.
 *
 * Recognisers end their session after silence or errors. This class starts a
 * new one each time, and queues the audio that arrives in between.
 */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
internal class SystemRecognizer(
  private val context: Context,
  private val locale: String,
  private val hints: List<String>,
  private val onTranscript: (text: String, isFinal: Boolean) -> Unit,
  private val onError: (code: String, message: String) -> Unit,
) {
  private val main = Handler(Looper.getMainLooper())
  private val queue = ArrayBlockingQueue<ByteArray>(QUEUE_CHUNKS)

  // Main thread only.
  private var recognizer: SpeechRecognizer? = null
  private var failures = 0
  private var reportedNetwork = false

  @Volatile private var sink: ParcelFileDescriptor.AutoCloseOutputStream? = null
  @Volatile private var running = false
  @Volatile private var heardAnything = false
  @Volatile private var reportedStall = false

  fun start() {
    running = true
    thread(name = "script-audio-writer", isDaemon = true) { writeLoop() }
    main.post { openSession() }
  }

  fun stop() {
    running = false
    main.post {
      main.removeCallbacksAndMessages(null)
      closeSession()
    }
  }

  /** Called on the recorder's audio thread, so this must never block. */
  fun feed(pcm: ByteArray) {
    if (!running || queue.offer(pcm)) return
    queue.poll()
    queue.offer(pcm)
    // Nobody is reading the pipe: this recogniser ignored the audio we offered.
    if (!heardAnything && !reportedStall) {
      reportedStall = true
      Log.w(TAG, "Audio queue is full and nothing has been recognised")
      onError("audio-source-unsupported", "This phone's speech service does not accept audio from the app.")
    }
  }

  private fun writeLoop() {
    while (running) {
      val stream = sink
      if (stream == null) {
        Thread.sleep(10)
        continue
      }
      val pcm = queue.poll(100, TimeUnit.MILLISECONDS) ?: continue
      try {
        stream.write(pcm)
      } catch (_: IOException) {
        // The recogniser closed its end. Its callback starts the next session.
        if (sink === stream) sink = null
      }
    }
  }

  private fun openSession() {
    if (!running) return
    closeSession()
    val (readEnd, writeEnd) = ParcelFileDescriptor.createPipe()
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
      putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, readEnd)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, Resampler.TARGET_RATE)
      putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
      if (hints.isNotEmpty()) {
        putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, ArrayList(hints))
      }
    }
    try {
      recognizer = SpeechRecognizer.createSpeechRecognizer(context).also {
        it.setRecognitionListener(Listener(it))
        it.startListening(intent)
        Log.i(TAG, "Session started for $locale")
      }
      sink = ParcelFileDescriptor.AutoCloseOutputStream(writeEnd)
    } catch (e: RuntimeException) {
      writeEnd.close()
      retryOrFail("start-failed", e.message ?: "Could not start speech recognition.")
    } finally {
      // startListening has duplicated it into the recogniser's process by the time it runs.
      main.postDelayed({ readEnd.close() }, 5_000)
    }
  }

  private fun closeSession() {
    val stream = sink
    sink = null
    try {
      stream?.close()
    } catch (_: IOException) {
    }
    recognizer?.destroy()
    recognizer = null
  }

  private fun reopen(delayMs: Long) {
    closeSession()
    if (running) main.postDelayed({ openSession() }, delayMs)
  }

  private fun retryOrFail(code: String, message: String) {
    failures++
    if (failures > MAX_FAILURES) {
      closeSession()
      running = false
      onError(code, message)
    } else {
      reopen(200L * failures)
    }
  }

  private inner class Listener(private val owner: SpeechRecognizer) : RecognitionListener {
    // A destroyed recogniser can still deliver a late callback.
    private fun isCurrent() = running && recognizer === owner

    private fun emit(bundle: Bundle?, isFinal: Boolean) {
      val text = bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
      if (text.isNullOrBlank() || !isCurrent()) return
      if (!heardAnything) Log.i(TAG, "First words received")
      failures = 0
      heardAnything = true
      onTranscript(text, isFinal)
    }

    override fun onPartialResults(partialResults: Bundle?) = emit(partialResults, false)
    override fun onSegmentResults(segmentResults: Bundle) = emit(segmentResults, true)
    override fun onResults(results: Bundle?) {
      emit(results, true)
      if (isCurrent()) reopen(0)
    }
    override fun onEndOfSegmentedSession() {
      if (isCurrent()) reopen(0)
    }

    override fun onError(error: Int) {
      Log.w(TAG, "Recogniser error $error, current=${isCurrent()}")
      if (!isCurrent()) return
      when (error) {
        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> reopen(100)
        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER -> {
          if (!reportedNetwork) {
            reportedNetwork = true
            // The queue fills while offline, which is not a stalled recogniser.
            reportedStall = true
            this@SystemRecognizer.onError(
              "network",
              "Speech lost its connection. Scroll by hand for now; following resumes when it returns.",
            )
          }
          reopen(2_000)
        }
        SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE ->
          fail("language-unavailable", "This phone's speech service does not have $locale.")
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
          fail("permission", "The speech service needs microphone permission.")
        else -> retryOrFail("recognizer-$error", "The speech service stopped (error $error).")
      }
    }

    private fun fail(code: String, message: String) {
      running = false
      closeSession()
      this@SystemRecognizer.onError(code, message)
    }

    override fun onReadyForSpeech(params: Bundle?) {
      Log.i(TAG, "Ready")
    }
    override fun onBeginningOfSpeech() = Unit
    override fun onRmsChanged(rmsdB: Float) = Unit
    override fun onBufferReceived(buffer: ByteArray?) = Unit
    override fun onEndOfSpeech() = Unit
    override fun onEvent(eventType: Int, params: Bundle?) = Unit
  }

  private companion object {
    const val TAG = "ScriptAudio"

    /** About 4 seconds, at the 20-40 ms buffers CameraX usually delivers. */
    const val QUEUE_CHUNKS = 150
    const val MAX_FAILURES = 5
  }
}
