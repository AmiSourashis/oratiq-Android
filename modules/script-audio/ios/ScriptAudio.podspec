Pod::Spec.new do |s|
  s.name           = 'ScriptAudio'
  s.version        = '1.0.0'
  s.summary        = 'Feeds the recorded sound to a speech engine'
  s.license        = 'UNLICENSED'
  s.author         = 'Teleprompter'
  s.homepage       = 'https://example.com'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AVFoundation', 'Speech'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files   = '**/*.swift'
end
