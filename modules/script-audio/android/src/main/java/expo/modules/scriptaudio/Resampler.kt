package expo.modules.scriptaudio

import java.nio.ByteBuffer

/**
 * Converts interleaved 16-bit PCM to 16 kHz mono, 16-bit little-endian.
 * Averages the source samples behind each output sample, which is enough
 * low-pass filtering for speech recognition. Repeats samples if the source is
 * slower than 16 kHz. Keeps its phase between buffers.
 */
internal class Resampler(private val sampleRate: Int, private val channels: Int) {
  private var sum = 0L
  private var count = 0
  private var phase = 0

  /** Loudest sample of the last [process] call, 0..1. */
  var peak = 0f
    private set

  fun process(input: ByteBuffer): ByteArray {
    val samples = input.asShortBuffer()
    val frames = samples.remaining() / channels
    val output = ByteArray(((frames.toLong() * TARGET_RATE / sampleRate).toInt() + 2) * 2)
    var written = 0
    var loudest = 0
    for (frame in 0 until frames) {
      var mixed = 0
      for (channel in 0 until channels) mixed += samples.get(frame * channels + channel)
      mixed /= channels
      loudest = maxOf(loudest, if (mixed < 0) -mixed else mixed)
      sum += mixed
      count++
      phase += TARGET_RATE
      if (phase >= sampleRate) {
        val value = (sum / count).toInt()
        while (phase >= sampleRate) {
          phase -= sampleRate
          output[written++] = value.toByte()
          output[written++] = (value shr 8).toByte()
        }
        sum = 0
        count = 0
      }
    }
    peak = loudest / 32768f
    return output.copyOf(written)
  }

  companion object {
    const val TARGET_RATE = 16_000
  }
}
