/** Whether the foreground location permission is granted. */
export type PermissionStatus = 'granted' | 'denied' | 'undetermined'

/**
 * How precise the granted location is: `full` (iOS precise location, Android
 * `ACCESS_FINE_LOCATION`) or `reduced` (iOS approximate location, Android
 * `ACCESS_COARSE_LOCATION` only).
 */
export type LocationPermissionAccuracy = 'full' | 'reduced'

/** The foreground location permission as the platform reports it. */
export interface NativePermissionResponse {
  status: PermissionStatus
  /** False once only the system Settings can grant it. */
  canAskAgain: boolean
  /** Set when `status` is `granted`. */
  accuracy?: LocationPermissionAccuracy
}
