import ActivityKit
import ExpoModulesCore

struct RunActivityState: Record {
  @Field var title: String = ""
  @Field var status: String = ""
  @Field var offPace: Bool = false
  @Field var distance: String = ""
  @Field var pace: String = ""
  @Field var elapsed: String = ""
  @Field var runningSince: Double? = nil
  @Field var step: String = ""
  @Field var stepLeft: String = ""
  @Field var stepEnds: Double? = nil

  var content: ActivityContent<RunActivityAttributes.ContentState> {
    ActivityContent(
      state: RunActivityAttributes.ContentState(
        title: title,
        status: status,
        offPace: offPace,
        distance: distance,
        pace: pace,
        elapsed: elapsed,
        runningSince: runningSince.map { Date(timeIntervalSince1970: $0 / 1000) },
        step: step,
        stepLeft: stepLeft,
        stepEnds: stepEnds.map { Date(timeIntervalSince1970: $0 / 1000) }
      ),
      staleDate: nil
    )
  }
}

public final class RunActivityModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RunActivity")

    AsyncFunction("start") { (state: RunActivityState) async throws in
      await Self.endAll()
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
      _ = try Activity.request(attributes: RunActivityAttributes(), content: state.content)
    }

    AsyncFunction("update") { (state: RunActivityState) async in
      let content = state.content
      for activity in Activity<RunActivityAttributes>.activities {
        await activity.update(content)
      }
    }

    AsyncFunction("end") { () async in
      await Self.endAll()
    }
  }

  private static func endAll() async {
    for activity in Activity<RunActivityAttributes>.activities {
      await activity.end(nil, dismissalPolicy: .immediate)
    }
  }
}
