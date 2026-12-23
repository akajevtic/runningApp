Pod::Spec.new do |s|
  s.name           = 'RunActivity'
  s.version        = '1.0.0'
  s.summary        = 'Shows the current run on the lock screen'
  s.description    = 'Shows the current run on the lock screen'
  s.license        = 'MIT'
  s.author         = 'akajevtic'
  s.homepage       = 'https://github.com/akajevtic/runningApp'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
