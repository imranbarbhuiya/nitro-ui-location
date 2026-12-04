// Device location for NitroUI: Core Location on iOS, the framework
// LocationManager on Android (no Google Play Services). Modelled on
// expo-location's foreground API, with a plain Promise and callback API.
import { Location as NativeLocation } from './Location.nitro'
import type { GeocodedAddress } from './types/GeocodedAddress'
import type { HeadingObject } from './types/HeadingObject'
import type { LocationAccuracy } from './types/LocationAccuracy'
import type { LocationCoords } from './types/LocationCoords'
import type { LocationObject } from './types/LocationObject'
import type {
  LocationPermissionAccuracy,
  NativePermissionResponse,
  PermissionStatus
} from './types/NativePermissionResponse'

export type {
  GeocodedAddress,
  HeadingObject,
  LocationAccuracy,
  LocationCoords,
  LocationObject,
  LocationPermissionAccuracy,
  PermissionStatus
}

// Types

/** The foreground location permission, in the shape Expo's permission APIs use. */
export interface PermissionResponse {
  status: PermissionStatus
  /** `status === 'granted'`. */
  granted: boolean
  /** False once only the system Settings can grant it. */
  canAskAgain: boolean
  /** Always `'never'`: the location permission doesn't expire. */
  expires: 'never'
  /**
   * How precise the granted location is: `full`, or `reduced` when the
   * person chose approximate location. Set only when granted.
   */
  accuracy?: LocationPermissionAccuracy
}

export interface CurrentPositionOptions {
  /** Default `'balanced'`. */
  accuracy?: LocationAccuracy
  /**
   * Reject with `TIMEOUT` when no fix arrives within this many milliseconds.
   * Without one the system's own limit applies: Android gives up after about
   * 30 s with `UNAVAILABLE`.
   */
  timeoutMs?: number
}

export interface LastKnownPositionOptions {
  /** Ignore a fix older than this many milliseconds. */
  maxAgeMs?: number
  /** Ignore a fix less precise than this many metres. */
  requiredAccuracy?: number
}

export interface WatchPositionOptions {
  /** Default `'balanced'`. */
  accuracy?: LocationAccuracy
  /** The shortest time between fixes, in milliseconds. Default 1000. */
  timeInterval?: number
  /** Send a fix only once the device has moved this many metres. Default 0 (every fix). */
  distanceInterval?: number
}

export interface Coordinate {
  latitude: number
  longitude: number
}

/** Removes a listener. Calling it again does nothing. */
export type Unsubscribe = () => void

// Errors

/**
 * - `PERMISSION_DENIED`: the foreground location permission isn't granted:
 *   ask with `requestForegroundPermissionsAsync`, or send the person to Settings.
 * - `SERVICES_DISABLED`: location services are off for the whole device.
 * - `TIMEOUT`: no fix arrived within `timeoutMs`.
 * - `UNAVAILABLE`: the device couldn't work out where it is, or has no
 *   compass or geocoder.
 * - `FAILED`: anything else: an invalid argument, the geocoder unreachable,
 *   a permission the app doesn't declare.
 */
export type LocationErrorCode = 'PERMISSION_DENIED' | 'SERVICES_DISABLED' | 'TIMEOUT' | 'UNAVAILABLE' | 'FAILED'

/** Every failure from this package. `message` is the native reason. */
export class LocationError extends Error {
  readonly code: LocationErrorCode

  constructor(code: LocationErrorCode, message: string) {
    super(message)
    this.name = 'LocationError'
    this.code = code
  }
}

const codes: Record<string, LocationErrorCode> = {
  'permission-denied': 'PERMISSION_DENIED',
  'services-disabled': 'SERVICES_DISABLED',
  timeout: 'TIMEOUT',
  unavailable: 'UNAVAILABLE',
  failed: 'FAILED'
}

/**
 * The native side starts each failure with `[code]`. Nitro puts the method
 * in front of it on iOS, and the exception's class name and stack trace
 * around it on Android, so look for it in the first line.
 */
const toLocationError = (error: unknown): LocationError => {
  if (error instanceof LocationError) return error
  const message = error instanceof Error ? error.message : String(error)
  const firstLine = message.split('\n')[0] ?? message
  const match = /\[(permission-denied|services-disabled|timeout|unavailable|failed)\]\s*(.*)$/.exec(firstLine)
  if (match) return new LocationError(codes[match[1]!]!, match[2]!)
  const reason = firstLine.replace(/^Location\.\w+\(\.\.\.\):\s*/, '').replace(/^[\w.$]+(Exception|Error):\s*/, '')
  return new LocationError('FAILED', reason)
}

// Native

let native: NativeLocation | undefined
const getNative = (): NativeLocation => (native ??= new NativeLocation())

const call = async <A>(run: (location: NativeLocation) => Promise<A>): Promise<A> => {
  try {
    return await run(getNative())
  } catch (error) {
    throw toLocationError(error)
  }
}

/**
 * Nitro structs carry no prototype, and optional fields come back as
 * `undefined` keys: copy the defined ones into a plain object.
 */
const plain = <A extends object>(value: A): A => {
  const out: Record<string, unknown> = {}
  for (const [key, field] of Object.entries(value)) if (field !== undefined) out[key] = field
  return out as A
}

const toLocationObject = (location: LocationObject): LocationObject => ({
  coords: plain(location.coords),
  timestamp: location.timestamp,
  mocked: location.mocked
})

const toPermissionResponse = (response: NativePermissionResponse): PermissionResponse => ({
  status: response.status,
  granted: response.status === 'granted',
  canAskAgain: response.canAskAgain,
  expires: 'never',
  ...(response.accuracy === undefined ? {} : { accuracy: response.accuracy })
})

const once = (remove: () => void): Unsubscribe => {
  let removed = false
  return () => {
    if (removed) return
    removed = true
    remove()
  }
}

// Permissions

/** The foreground location permission, without prompting. */
export const getForegroundPermissionsAsync = (): Promise<PermissionResponse> =>
  call((l) => l.getForegroundPermission()).then(toPermissionResponse)

/**
 * Asks for the foreground ("While Using") location permission when the
 * system still can, and resolves with the answer. Rejects with `FAILED`
 * when the app doesn't declare it (Info.plist key or manifest permission).
 */
export const requestForegroundPermissionsAsync = (): Promise<PermissionResponse> =>
  call((l) => l.requestForegroundPermission()).then(toPermissionResponse)

/** Same as `getForegroundPermissionsAsync`. */
export const getPermissionsAsync = getForegroundPermissionsAsync
/** Same as `requestForegroundPermissionsAsync`. */
export const requestPermissionsAsync = requestForegroundPermissionsAsync

// Position

/** Whether location services are on for the device. Never rejects: an error reads as off. */
export const hasServicesEnabledAsync = (): Promise<boolean> =>
  call((l) => l.hasServicesEnabled()).catch(() => false)

/** A fresh fix. Can take seconds, more at `highest` accuracy or indoors. */
export const getCurrentPositionAsync = (options: CurrentPositionOptions = {}): Promise<LocationObject> =>
  call((l) => l.getCurrentPosition(options.accuracy ?? 'balanced', options.timeoutMs)).then(toLocationObject)

/**
 * The newest fix the system already has, at once and without using the
 * GPS, or `null` when it has none that fits the options. It may be stale.
 */
export const getLastKnownPositionAsync = (options: LastKnownPositionOptions = {}): Promise<LocationObject | null> =>
  call((l) => l.getLastKnownPosition(options.maxAgeMs, options.requiredAccuracy)).then((location) =>
    location === undefined ? null : toLocationObject(location)
  )

/**
 * Fixes as the device moves, until the returned function is called. Throws
 * a `LocationError` when watching can't start (no permission, services off).
 * Errors after it starts (the permission or location services turned off)
 * go to `onError`, once, and end the watch.
 */
export const watchPosition = (
  options: WatchPositionOptions,
  onPosition: (location: LocationObject) => void,
  onError?: (error: LocationError) => void
): Unsubscribe => {
  try {
    const subscription = getNative().addPositionListener(
      options.accuracy ?? 'balanced',
      options.timeInterval ?? 1000,
      options.distanceInterval ?? 0,
      (location) => onPosition(toLocationObject(location)),
      (message) => onError?.(toLocationError(message))
    )
    return once(() => subscription.remove())
  } catch (error) {
    throw toLocationError(error)
  }
}

/**
 * The compass heading each time it moves by a degree or more, until the
 * returned function is called. Needs no permission, but `trueHeading` needs
 * a location fix, so it's left out until location is granted and the device
 * has one. Throws `UNAVAILABLE` without a compass (the iOS simulator).
 */
export const watchHeading = (
  onHeading: (heading: HeadingObject) => void,
  onError?: (error: LocationError) => void
): Unsubscribe => {
  try {
    const subscription = getNative().addHeadingListener(
      (heading) => onHeading(plain(heading)),
      (message) => onError?.(toLocationError(message))
    )
    return once(() => subscription.remove())
  } catch (error) {
    throw toLocationError(error)
  }
}

/** The current compass heading: the first reading `watchHeading` sends. */
export const getHeadingAsync = (): Promise<HeadingObject> =>
  new Promise((resolve, reject) => {
    let unsubscribe: Unsubscribe | undefined
    let settled = false
    const settle = (run: () => void) => {
      if (settled) return
      settled = true
      // A reading can arrive before watchHeading returns its unsubscribe.
      void Promise.resolve().then(() => unsubscribe?.())
      run()
    }
    try {
      unsubscribe = watchHeading(
        (heading) => settle(() => resolve(heading)),
        (error) => settle(() => reject(error))
      )
    } catch (error) {
      reject(toLocationError(error))
    }
  })

// Geocoding

/**
 * The addresses at a coordinate: `CLGeocoder` on iOS, `Geocoder` on
 * Android. Needs a network connection, and the platforms rate-limit it, so
 * don't call it for every fix. An empty array means nothing is there.
 */
export const reverseGeocodeAsync = ({ latitude, longitude }: Coordinate): Promise<GeocodedAddress[]> =>
  call((l) => l.reverseGeocode(latitude, longitude)).then((addresses) => addresses.map(plain))
