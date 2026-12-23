import ActivityKit
import Foundation

struct RunActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var title: String
    var status: String
    var offPace: Bool
    var distance: String
    var pace: String
    var elapsed: String
    var runningSince: Date?
    var step: String
    var stepLeft: String
    var stepEnds: Date?
  }
}
