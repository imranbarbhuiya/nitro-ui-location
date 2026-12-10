# nitro-ui-location

Device location for NitroUI apps on iOS, Android and macOS: current and last known position, position and compass watching, reverse geocoding and the location permission.

Modelled on [`expo-location`](https://docs.expo.dev/versions/latest/sdk/location/)'s foreground API, with a plain Promise and callback API.

## Platforms

| Platform | Minimum | Built on |
| --- | --- | --- |
| iOS | 16.0 | Core Location (`CLLocationManager`, `CLGeocoder`) |
| macOS | 13.0 | Core Location. No compass. |
| Android | 8.0 (API 26) | The framework `LocationManager` via AndroidX `LocationManagerCompat`, `Geocoder`, the accelerometer and magnetometer. No Google Play Services. |

Requires NitroUI 0.3 (`nitro-ui-renderer` >= 0.3.0) and `nitro-core` 1.0 alpha.

## Install

```sh
bun add nitro-ui-location
# or
npm install nitro-ui-location
```

Then link the native module and rebuild the app:

```sh
bun run nitro-ui prepare
bun run nitro-ui ios      # or: bun run nitro-ui android
```

`nitro-ui prepare` links every dependency whose `nitro.json` is a bare Nitro module, so nothing else needs registering. On Android the module adds `androidx.core:core` to the app.

## Native setup

Every location read needs the foreground location permission. The compass (`watchHeading`) works without it, but leaves out `trueHeading`.

### iOS: `ios/<App>/Info.plist`

Required. iOS terminates an app that asks for location without this key; `requestForegroundPermissionsAsync` rejects with `FAILED` instead of prompting when it is missing.

```xml
<key>NSLocationWhenInUseUsageDescription</key>
<string>Shows where you are and the address there.</string>
```

No entitlement or background mode is needed: this package only reads location while the app is in use.

### macOS: `macos/<App>/Info.plist`

The same `NSLocationWhenInUseUsageDescription` key. A sandboxed app, or one signed with the hardened runtime, also needs the `com.apple.security.personal-information.location` entitlement.

### Android: `android/app/src/main/AndroidManifest.xml`

Inside `<manifest>`:

```xml
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
```

Declare both so the person can choose precise or approximate location (Android 12+). With only `ACCESS_COARSE_LOCATION`, fixes come from the network provider. `INTERNET` (in the NitroUI template already) is needed for reverse geocoding.

## Usage

```tsx
import {
  getCurrentPositionAsync,
  LocationError,
  requestForegroundPermissionsAsync,
  reverseGeocodeAsync,
  watchPosition
} from 'nitro-ui-location'

const { granted } = await requestForegroundPermissionsAsync()
if (granted) {
  try {
    const { coords } = await getCurrentPositionAsync({ accuracy: 'high', timeoutMs: 10_000 })
    const [address] = await reverseGeocodeAsync(coords)
    console.log(coords.latitude, coords.longitude, address?.formattedAddress)
  } catch (error) {
    if (error instanceof LocationError && error.code === 'TIMEOUT') {
      // No fix within 10 s.
    }
  }
}

// In a component:
useEffect(() => {
  const unsubscribe = watchPosition(
    { accuracy: 'balanced', distanceInterval: 10 },
    (location) => setLocation(location),
    (error) => setError(error.code)
  )
  return unsubscribe
}, [])
```

## API

### Permission

#### `getForegroundPermissionsAsync(): Promise<PermissionResponse>`

The foreground location permission, without prompting. `getPermissionsAsync` is the same function.

#### `requestForegroundPermissionsAsync(): Promise<PermissionResponse>`

Asks for the foreground ("While Using") permission when the system still can, and resolves with the answer; resolves at once when it can't. On Android, with approximate location granted, it offers the upgrade to precise. Rejects with `FAILED` when the app doesn't declare the permission, or on Android when no screen is showing. `requestPermissionsAsync` is the same function.

```ts
interface PermissionResponse {
  status: 'granted' | 'denied' | 'undetermined'
  granted: boolean // status === 'granted'
  canAskAgain: boolean // false once only Settings can grant it
  expires: 'never'
  accuracy?: 'full' | 'reduced' // set when granted; 'reduced' is approximate location
}
```

### Position

#### `hasServicesEnabledAsync(): Promise<boolean>`

Whether location services are on for the device (iOS) or any location provider is enabled (Android). Never rejects.

#### `getCurrentPositionAsync(options?): Promise<LocationObject>`

A fresh fix. Options:

| Option | Type | Default | |
| --- | --- | --- | --- |
| `accuracy` | `LocationAccuracy` | `'balanced'` | How precise a fix to ask for. |
| `timeoutMs` | `number` | none | Reject with `TIMEOUT` when no fix arrives in time. Without it Android gives up after about 30 s with `UNAVAILABLE`. |

#### `getLastKnownPositionAsync(options?): Promise<LocationObject | null>`

The newest fix the system already has, without asking for a new one, or `null` when there's none that fits. Options: `maxAgeMs` (ignore older fixes) and `requiredAccuracy` (ignore fixes less precise than this many metres).

#### `watchPosition(options, onPosition, onError?): Unsubscribe`

Fixes as the device moves, until the returned function is called. Options: `accuracy` (default `'balanced'`), `timeInterval` (shortest time between fixes in ms, default 1000) and `distanceInterval` (metres moved before the next fix, default 0). Throws a `LocationError` when watching can't start (no permission, services off). If the permission or location services are turned off while watching, `onError` is called once and the watch ends.

### Compass

#### `watchHeading(onHeading, onError?): Unsubscribe`

The compass heading each time it moves by a degree or more. Throws `UNAVAILABLE` when the device has no compass (the iOS simulator has none).

#### `getHeadingAsync(): Promise<HeadingObject>`

The first reading `watchHeading` sends.

### Geocoding

#### `reverseGeocodeAsync({ latitude, longitude }): Promise<GeocodedAddress[]>`

The addresses at a coordinate: `CLGeocoder` on iOS, `Geocoder` on Android. Needs a network connection and is rate-limited by both platforms, so don't call it for every fix. An empty array means nothing is there (open sea). Rejects with `FAILED` for an invalid coordinate.

### Types

```ts
type LocationAccuracy = 'lowest' | 'low' | 'balanced' | 'high' | 'highest' | 'best-for-navigation'

interface LocationObject {
  coords: LocationCoords
  timestamp: number // ms since the epoch
  mocked: boolean // from a simulator or mock provider
}

interface LocationCoords {
  latitude: number
  longitude: number
  altitude?: number // metres above the WGS 84 ellipsoid
  accuracy?: number // horizontal radius of uncertainty, metres
  altitudeAccuracy?: number
  heading?: number // direction of travel, degrees from true north
  speed?: number // metres per second
}

interface HeadingObject {
  trueHeading?: number // left out until the device has a location
  magHeading: number
  accuracy: number // 3 high, 2 medium, 1 low, 0 unreliable
}

interface GeocodedAddress {
  name?: string
  streetNumber?: string
  street?: string
  district?: string
  city?: string
  subregion?: string
  region?: string
  postalCode?: string
  country?: string
  isoCountryCode?: string
  timezone?: string // iOS only
  formattedAddress?: string
}

type Unsubscribe = () => void
```

Fields a fix or geocoder doesn't have are left out, not `null`.

### Errors

Every rejection and throw is a `LocationError` with a `code`:

| Code | When |
| --- | --- |
| `PERMISSION_DENIED` | The foreground location permission isn't granted, or was turned off while watching. |
| `SERVICES_DISABLED` | Location services are off for the device, or were turned off while watching. |
| `TIMEOUT` | No fix arrived within `timeoutMs`. |
| `UNAVAILABLE` | The device couldn't work out where it is, or has no location service, compass or geocoder. |
| `FAILED` | Anything else: an invalid argument, the geocoder unreachable, an undeclared permission. |

## Platform differences and limitations

- **Foreground only.** No background location, geofencing, region monitoring or `startLocationUpdatesAsync`.
- **No forward geocoding** (`geocodeAsync`) yet.
- **Android uses no Google Play Services.** From Android 12 it uses the framework's fused provider; before that it picks GPS for `high` and above and the network provider for less. Accuracy levels map onto three request qualities on Android (`lowest`; `low`/`balanced`; `high` and above).
- **`timeInterval` on iOS:** Core Location has no time interval, so fixes closer together than it are dropped in the module.
- **Timeouts:** without `timeoutMs`, Android's `getCurrentPositionAsync` gives up after about 30 s; iOS waits for Core Location's own answer.
- **Compass:** Android computes the heading from the accelerometer and magnetometer. `trueHeading` needs a location for the magnetic declination: on Android it comes from the last known fix when the watch starts, on iOS once Core Location has one. The iOS simulator and Macs have no compass, so `watchHeading` and `getHeadingAsync` fail with `UNAVAILABLE` there.
- **Geocoding:** `timezone` is iOS only. Before Android 13 the geocoder blocks a background thread while it asks the network.
- **`canAskAgain` on Android** is tracked by this package (a denial after a rationale, or a second denial, means "don't ask again"), because Android doesn't report it directly.
- **0.1.0 is tested on the iOS simulator only.** Every function was run on an iOS 26.5 simulator (the compass only as far as its `UNAVAILABLE` error, since the simulator has none). Android compiles but hasn't been run on a device or emulator yet.

## Expo equivalent

This package covers the foreground part of [`expo-location`](https://docs.expo.dev/versions/latest/sdk/location/): `getForegroundPermissionsAsync`, `requestForegroundPermissionsAsync`, `hasServicesEnabledAsync`, `getCurrentPositionAsync`, `getLastKnownPositionAsync`, `watchPositionAsync` (here `watchPosition`, synchronous, returning an unsubscribe function), `watchHeadingAsync` (here `watchHeading`), `getHeadingAsync` and `reverseGeocodeAsync`. Accuracy is a string (`'high'`) instead of the `Accuracy` enum, and errors are `LocationError`s with a `code`.

## License

MIT © 2026 Jon Stuebe
