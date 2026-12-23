import AVFoundation
import ExpoModulesCore
import Speech

/// Receives a copy of the sound being recorded and passes it to a speech engine.
///
/// The patched VisionCamera posts each audio buffer as a notification, which
/// avoids linking this pod against VisionCamera's C++ module.
public final class ScriptAudioModule: Module {
  private static let tap = Notification.Name("ScriptAudioTap")

  private let lock = NSLock()
  private var system: SystemRecognizer?
  private var sendPcm = false
  private var observer: NSObjectProtocol?

  // Audio queue only.
  private let converter = PcmConverter()
  private var totalBytes = 0
  private var bytesSinceStats = 0
  private var loudest: Float = 0

  public func definition() -> ModuleDefinition {
    Name("ScriptAudio")

    Events("onAudio", "onTranscript", "onSpeechError", "onStats")

    Function("isSystemSpeechAvailable") { () -> Bool in
      return true
    }

    AsyncFunction("requestSpeechPermission") { (promise: Promise) in
      SFSpeechRecognizer.requestAuthorization { status in
        promise.resolve(status == .authorized)
      }
    }

    Function("startSystemSpeech") { (locale: String, hints: [String]) in
      self.stop()
      guard
        let system = SystemRecognizer(
          locale: locale, hints: hints,
          onTranscript: { [weak self] text, isFinal in
            self?.sendEvent("onTranscript", ["text": text, "isFinal": isFinal])
          },
          onError: { [weak self] code, message in
            self?.sendEvent("onSpeechError", ["code": code, "message": message])
          })
      else {
        throw Exception(
          name: "ERR_LANGUAGE", description: "Apple's speech service does not have \(locale).")
      }
      system.start()
      self.lock.withLock { self.system = system }
      self.observe()
    }

    Function("startPcm") {
      self.stop()
      self.lock.withLock { self.sendPcm = true }
      self.observe()
    }

    Function("stop") { self.stop() }

    // iOS mutes haptics while an app uses the microphone, unless it asks for them.
    Function("setHapticsAllowed") { (allowed: Bool) in
      try? AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(allowed)
    }

    Function("deleteRecording") { (path: String) in
      let file = URL(fileURLWithPath: path.replacingOccurrences(of: "file://", with: ""))
        .resolvingSymlinksInPath()
      let temporary = FileManager.default.temporaryDirectory.resolvingSymlinksInPath()
      guard file.path.hasPrefix(temporary.path + "/") else { return }
      try? FileManager.default.removeItem(at: file)
    }

    OnDestroy { self.stop() }
  }

  private func observe() {
    // No queue: runs synchronously on VisionCamera's audio queue.
    observer = NotificationCenter.default.addObserver(forName: Self.tap, object: nil, queue: nil) {
      [weak self] notification in
      guard let object = notification.object else { return }
      self?.onAudio(object as! CMSampleBuffer)
    }
  }

  private func stop() {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    observer = nil
    let previous = lock.withLock { () -> SystemRecognizer? in
      defer { system = nil }
      sendPcm = false
      return system
    }
    previous?.stop()
  }

  private func onAudio(_ sample: CMSampleBuffer) {
    let (system, sendPcm) = lock.withLock { (self.system, self.sendPcm) }
    system?.feed(sample)
    guard let pcm = converter.convert(sample) else { return }
    if sendPcm { sendEvent("onAudio", ["pcm": pcm]) }

    pcm.withUnsafeBytes { raw in
      for value in raw.bindMemory(to: Int16.self) {
        loudest = max(loudest, abs(Float(value)) / 32768)
      }
    }
    totalBytes += pcm.count
    bytesSinceStats += pcm.count
    let bytesPerSecond = Int(PcmConverter.sampleRate) * 2
    if bytesSinceStats >= bytesPerSecond / 4 {
      sendEvent(
        "onStats", ["seconds": Double(totalBytes) / Double(bytesPerSecond), "level": loudest])
      bytesSinceStats = 0
      loudest = 0
    }
  }
}
