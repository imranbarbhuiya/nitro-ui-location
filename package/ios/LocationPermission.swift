internal import CoreLocation
internal import Foundation
internal import NitroModules

/// The foreground ("While Using") location permission, through one
/// `CLLocationManager` that lives on the main thread (where the host calls
/// in) so its delegate is called. iOS prompts once: after any answer a denial
/// can only be changed in Settings.
final class LocationPermission: NSObject, CLLocationManagerDelegate {
  private let manager = CLLocationManager()
  /// Every caller waiting on the one open prompt.
  private var pending: [Promise___NitroLocation__NativePermissionResponse] = []

  override init() {
    super.init()
    manager.delegate = self
  }

  var current: NativePermissionResponse {
    switch manager.authorizationStatus {
    case .notDetermined:
      return NativePermissionResponse(status: .undetermined, canAskAgain: true, accuracy: nil)
    case .authorizedWhenInUse, .authorizedAlways:
      let accuracy: LocationPermissionAccuracy = manager.accuracyAuthorization == .reducedAccuracy ? .reduced : .full
      return NativePermissionResponse(status: .granted, canAskAgain: true, accuracy: accuracy)
    default:
      return NativePermissionResponse(status: .denied, canAskAgain: false, accuracy: nil)
    }
  }

  func request() throws -> any Promise<NativePermissionResponse> {
    guard manager.authorizationStatus == .notDetermined else { return .resolved(with: current) }
    let key = "NSLocationWhenInUseUsageDescription"
    guard Bundle.main.object(forInfoDictionaryKey: key) != nil else {
      // iOS ends the app if it prompts without one.
      throw LocationFailure.failed.error("This app's Info.plist has no \(key), which iOS requires before asking for location.")
    }
    let promise = Promise___NitroLocation__NativePermissionResponse.pending()
    pending.append(promise)
    if pending.count == 1 { manager.requestWhenInUseAuthorization() }
    return promise
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    // Also called once when the manager is created; only an answer ends a request.
    guard manager.authorizationStatus != .notDetermined, !pending.isEmpty else { return }
    let waiting = pending
    pending = []
    let response = current
    for promise in waiting { promise.resolve(result: response) }
  }
}
