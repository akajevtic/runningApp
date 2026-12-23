import ActivityKit
import SwiftUI
import WidgetKit

@main
struct LockScreenBundle: WidgetBundle {
  var body: some Widget {
    RunLiveActivity()
  }
}

struct RunLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: RunActivityAttributes.self) { context in
      VStack(spacing: 10) {
        HStack {
          Text(context.state.title).foregroundColor(.white.opacity(0.7))
          Spacer()
          StatusText(state: context.state)
        }
        .font(.subheadline.weight(.medium))
        Figures(state: context.state)
      }
      .padding(16)
      .activityBackgroundTint(.black)
      .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Text(context.state.title).font(.subheadline).foregroundColor(.white.opacity(0.7))
        }
        DynamicIslandExpandedRegion(.trailing) {
          StatusText(state: context.state).font(.subheadline)
        }
        DynamicIslandExpandedRegion(.bottom) {
          Figures(state: context.state)
        }
      } compactLeading: {
        Text(context.state.distance).monospacedDigit()
      } compactTrailing: {
        Text(context.state.pace).monospacedDigit()
      } minimal: {
        Text(context.state.distance).monospacedDigit().minimumScaleFactor(0.5)
      }
    }
  }
}

struct StatusText: View {
  let state: RunActivityAttributes.ContentState

  var body: some View {
    Text(state.status)
      .foregroundColor(state.offPace ? Color(red: 1, green: 0.54, blue: 0.5) : .white)
  }
}

struct Figures: View {
  let state: RunActivityAttributes.ContentState

  var body: some View {
    HStack(alignment: .bottom) {
      Figure(label: "Time") {
        if let since = state.runningSince {
          Text(timerInterval: since...since.addingTimeInterval(86_400), countsDown: false)
        } else {
          Text(state.elapsed)
        }
      }
      Figure(label: "Pace (/km)") { Text(state.pace) }
      Figure(label: "Distance (km)") { Text(state.distance) }
    }
  }
}

struct Figure<Value: View>: View {
  let label: String
  @ViewBuilder let value: Value

  var body: some View {
    VStack(spacing: 2) {
      value
        .font(.system(size: 30, weight: .semibold))
        .monospacedDigit()
        .multilineTextAlignment(.center)
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .foregroundColor(.white)
      Text(label).font(.caption).foregroundColor(.white.opacity(0.7))
    }
    .frame(maxWidth: .infinity)
  }
}
