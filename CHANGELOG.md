# Changelog

## 0.1.0 — initial release

- Foreground location permission: `getForegroundPermissionsAsync` and `requestForegroundPermissionsAsync` (aliases `getPermissionsAsync`, `requestPermissionsAsync`), returning a `PermissionResponse` with `accuracy: 'full' | 'reduced'`.
- `hasServicesEnabledAsync`, `getCurrentPositionAsync` (accuracy, timeout) and `getLastKnownPositionAsync` (max age, required accuracy).
- `watchPosition` (accuracy, time and distance interval) and `watchHeading` / `getHeadingAsync`, returning unsubscribe functions.
- `reverseGeocodeAsync`.
- Typed failures: every rejection and throw is a `LocationError` with a `code`.
- iOS 16+ (Core Location) and Android 8.0 / API 26+ (framework `LocationManager`, no Google Play Services).
