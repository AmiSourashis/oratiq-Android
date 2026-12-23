import AVFoundation

/// Converts captured audio to 16 kHz mono, 16-bit little-endian PCM.
final class PcmConverter {
  static let sampleRate = 16_000.0

  private let output = AVAudioFormat(
    commonFormat: .pcmFormatInt16, sampleRate: sampleRate, channels: 1, interleaved: true)!
  private var converter: AVAudioConverter?

  func convert(_ sample: CMSampleBuffer) -> Data? {
    guard let description = CMSampleBufferGetFormatDescription(sample) else { return nil }
    let input = AVAudioFormat(cmAudioFormatDescription: description)
    let frames = AVAudioFrameCount(CMSampleBufferGetNumSamples(sample))
    guard frames > 0, let source = AVAudioPCMBuffer(pcmFormat: input, frameCapacity: frames) else {
      return nil
    }
    source.frameLength = frames
    guard
      CMSampleBufferCopyPCMDataIntoAudioBufferList(
        sample, at: 0, frameCount: Int32(frames), into: source.mutableAudioBufferList) == noErr
    else { return nil }

    if converter?.inputFormat != input {
      converter = AVAudioConverter(from: input, to: output)
    }
    let capacity = AVAudioFrameCount(Double(frames) * Self.sampleRate / input.sampleRate) + 32
    guard let converter, let target = AVAudioPCMBuffer(pcmFormat: output, frameCapacity: capacity)
    else { return nil }

    var consumed = false
    var error: NSError?
    converter.convert(to: target, error: &error) { _, status in
      // .noDataNow (not .endOfStream) keeps the resampler's state for the next buffer.
      if consumed {
        status.pointee = .noDataNow
        return nil
      }
      consumed = true
      status.pointee = .haveData
      return source
    }
    guard error == nil, target.frameLength > 0, let samples = target.int16ChannelData else {
      return nil
    }
    return Data(bytes: samples[0], count: Int(target.frameLength) * 2)
  }
}
