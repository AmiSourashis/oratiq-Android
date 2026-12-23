import AVFoundation
import Speech

/// Runs Apple's speech recogniser on the audio being recorded.
///
/// Server-based recognition is limited to about a minute per request, so this
/// moves to a fresh request before that. All state is confined to `queue`.
final class SystemRecognizer {
  private static let requestLifetime: TimeInterval = 50
  private static let failuresBeforeNotice = 5

  private let queue = DispatchQueue(label: "teleprompter.speech")
  private let recognizer: SFSpeechRecognizer
  private let hints: [String]
  private let onTranscript: (String, Bool) -> Void
  private let onError: (String, String) -> Void

  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var generation = 0
  private var openedAt = Date()
  private var latestText = ""
  private var failures = 0
  private var running = false

  init?(
    locale: String, hints: [String],
    onTranscript: @escaping (String, Bool) -> Void,
    onError: @escaping (String, String) -> Void
  ) {
    guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: locale)) else { return nil }
    self.recognizer = recognizer
    self.hints = hints
    self.onTranscript = onTranscript
    self.onError = onError
  }

  func start() {
    queue.async {
      self.running = true
      self.openRequest()
    }
  }

  func stop() {
    queue.async {
      self.running = false
      self.closeRequest()
    }
  }

  func feed(_ sample: CMSampleBuffer) {
    queue.async {
      guard self.running else { return }
      if Date().timeIntervalSince(self.openedAt) > Self.requestLifetime {
        self.openRequest()
      }
      self.request?.appendAudioSampleBuffer(sample)
    }
  }

  private func closeRequest() {
    generation += 1
    // Keep what was heard so far: the closed request can no longer finalise it.
    if !latestText.isEmpty {
      onTranscript(latestText, true)
      latestText = ""
    }
    request?.endAudio()
    task?.cancel()
    request = nil
    task = nil
  }

  private func openRequest() {
    closeRequest()
    let request = SFSpeechAudioBufferRecognitionRequest()
    request.shouldReportPartialResults = true
    request.taskHint = .dictation
    request.contextualStrings = hints
    request.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition
    self.request = request
    openedAt = Date()

    let current = generation
    task = recognizer.recognitionTask(with: request) { [weak self] result, error in
      guard let self else { return }
      self.queue.async {
        guard self.running, self.generation == current else { return }
        if let result {
          self.failures = 0
          self.latestText = result.isFinal ? "" : result.bestTranscription.formattedString
          self.onTranscript(result.bestTranscription.formattedString, result.isFinal)
        }
        if let error {
          self.recover(from: error)
        } else if result?.isFinal == true {
          self.openRequest()
        }
      }
    }
  }

  private func recover(from error: Error) {
    closeRequest()
    let failure = error as NSError
    let heardNothing = failure.domain == "kAFAssistantErrorDomain" && failure.code == 1110
    if !heardNothing { failures += 1 }
    if !heardNothing && failures == Self.failuresBeforeNotice {
      onError(
        "recognizer",
        "Speech stopped (\(error.localizedDescription)). Scroll by hand for now; following resumes when it returns."
      )
    }
    queue.asyncAfter(deadline: .now() + min(0.2 * Double(max(failures, 1)), 3)) {
      if self.running && self.request == nil { self.openRequest() }
    }
  }
}
