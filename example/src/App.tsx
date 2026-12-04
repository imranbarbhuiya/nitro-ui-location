// One screen that calls every function in nitro-ui-location and shows the
// results: the permission, location services, one-off fixes at each
// accuracy, watching position and the compass, reverse geocoding, and
// typed failures.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  getCurrentPositionAsync,
  getForegroundPermissionsAsync,
  getHeadingAsync,
  getLastKnownPositionAsync,
  getPermissionsAsync,
  hasServicesEnabledAsync,
  type HeadingObject,
  type LocationAccuracy,
  LocationError,
  type LocationObject,
  type PermissionResponse,
  requestForegroundPermissionsAsync,
  requestPermissionsAsync,
  reverseGeocodeAsync,
  type Unsubscribe,
  watchHeading,
  watchPosition
} from 'nitro-ui-location'
import { ScrollView, ScrollViewContent, TapGestureRecognizer, Text, useColorScheme, useSafeAreaInsets, View } from 'nitro-ui-renderer'

const accuracies: ReadonlyArray<LocationAccuracy> = ['balanced', 'high', 'highest', 'best-for-navigation', 'lowest', 'low']

const next = <A,>(values: ReadonlyArray<A>, current: A): A => values[(values.indexOf(current) + 1) % values.length]!

const describeError = (error: unknown): string =>
  error instanceof LocationError ? `${error.code}: ${error.message}` : `Unexpected: ${String(error)}`

const describePermission = (response: PermissionResponse) =>
  `Location: ${response.status}${response.accuracy === undefined ? '' : ` (${response.accuracy})`}, can ask again: ${
    response.canAskAgain ? 'yes' : 'no'
  }`

const describeLocation = (location: LocationObject | null): string => {
  if (location === null) return 'None that fits.'
  const { coords } = location
  const optional = [
    coords.accuracy === undefined ? null : `±${coords.accuracy.toFixed(0)} m`,
    coords.altitude === undefined ? null : `alt ${coords.altitude.toFixed(0)} m`,
    coords.speed === undefined ? null : `${coords.speed.toFixed(1)} m/s`,
    coords.heading === undefined ? null : `course ${coords.heading.toFixed(0)}°`,
    location.mocked ? 'mocked' : null
  ].filter((part) => part !== null)
  const age = ((Date.now() - location.timestamp) / 1000).toFixed(0)
  return `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}  ${optional.join(' · ')}  (${age} s old)`
}

const describeHeading = (heading: HeadingObject): string =>
  `magnetic ${heading.magHeading.toFixed(0)}°, true ${
    heading.trueHeading === undefined ? '—' : `${heading.trueHeading.toFixed(0)}°`
  }, accuracy ${heading.accuracy}`

// UI pieces

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  const onPressRef = useRef(onPress)
  onPressRef.current = onPress
  const gestures = useMemo(() => {
    const gesture = new TapGestureRecognizer()
    gesture.onTap = () => onPressRef.current()
    return [gesture]
  }, [])
  return (
    <View
      layout={{ flex: 1, paddingVertical: 10, paddingHorizontal: 12, alignItems: 'center' }}
      style={{ cornerRadius: 12, background: 'rgba(120, 120, 128, 0.16)' }}
      gestureRecognizers={gestures}
    >
      <Text fontSize={16} color="#0a84ff">
        {label}
      </Text>
    </View>
  )
}

function Row({ children }: { children: React.ReactNode }) {
  return <View layout={{ flexDirection: 'row', gap: 8 }}>{children}</View>
}

function Section({ title }: { title: string }) {
  return (
    <Text fontSize={13} color={0x8e8e93ff} layout={{ marginTop: 12 }}>
      {title}
    </Text>
  )
}

function Line({ text }: { text: string }) {
  const colorScheme = useColorScheme()
  return (
    <Text fontSize={15} color={colorScheme === 'dark' ? 'white' : 'black'}>
      {text}
    </Text>
  )
}

/** A line of text and a way to fill it from a Promise. */
function useResult(initial = '') {
  const [text, setText] = useState(initial)
  const run = <A,>(promise: () => Promise<A>, describe: (value: A) => string) => {
    setText('Working…')
    try {
      promise().then(
        (value) => setText(describe(value)),
        (error) => setText(describeError(error))
      )
    } catch (error) {
      setText(describeError(error))
    }
  }
  return [text, run, setText] as const
}

// Screen

function LocationDemo() {
  const insets = useSafeAreaInsets()
  const [permission, runPermission] = useResult('Not checked.')
  const [services, runServices] = useResult('Not checked.')
  const [accuracy, setAccuracy] = useState<LocationAccuracy>('balanced')
  const [position, runPosition] = useResult('No fix yet.')
  const [lastFix, setLastFix] = useState<LocationObject | null>(null)
  const [lastKnown, runLastKnown] = useResult('Not read.')
  const [watching, setWatching] = useState(false)
  const [watched, setWatched] = useState('Not watching.')
  const [fixes, setFixes] = useState(0)
  const [headingOn, setHeadingOn] = useState(false)
  const [heading, setHeading] = useState('Not watching.')
  const [oneHeading, runOneHeading] = useResult('Not read.')
  const [geocode, runGeocode] = useResult('Not looked up.')
  const [failure, runFailure, setFailure] = useResult('')

  // Watching runs while its toggle is on, and stops when the screen goes.
  useEffect(() => {
    if (!watching) return
    let unsubscribe: Unsubscribe | undefined
    setFixes(0)
    setWatched(`Watching at ${accuracy}…`)
    try {
      unsubscribe = watchPosition(
        { accuracy, timeInterval: 1000, distanceInterval: 0 },
        (location) => {
          setLastFix(location)
          setFixes((count) => count + 1)
          setWatched(describeLocation(location))
        },
        (error) => {
          setWatched(`Stopped. ${describeError(error)}`)
          setWatching(false)
        }
      )
    } catch (error) {
      setWatched(describeError(error))
      setWatching(false)
    }
    return () => unsubscribe?.()
  }, [watching, accuracy])

  useEffect(() => {
    if (!headingOn) return
    let unsubscribe: Unsubscribe | undefined
    setHeading('Waiting for the compass…')
    try {
      unsubscribe = watchHeading(
        (value) => setHeading(describeHeading(value)),
        (error) => {
          setHeading(`Stopped. ${describeError(error)}`)
          setHeadingOn(false)
        }
      )
    } catch (error) {
      setHeading(describeError(error))
      setHeadingOn(false)
    }
    return () => unsubscribe?.()
  }, [headingOn])

  const current = (timeoutMs?: number) =>
    runPosition(
      () => getCurrentPositionAsync(timeoutMs === undefined ? { accuracy } : { accuracy, timeoutMs }),
      (location) => {
        setLastFix(location)
        return describeLocation(location)
      }
    )

  const coordinate = lastFix?.coords ?? { latitude: 33.4484, longitude: -112.074 }

  return (
    <ScrollView layout={{ flex: 1 }}>
      <ScrollViewContent
        layout={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20, paddingHorizontal: 20, gap: 10 }}
      >
        <Text fontSize={28} color={0x0a84ffff}>
          nitro-ui-location
        </Text>
        <Text fontSize={15} color={0x8e8e93ff}>
          Core Location on iOS, the framework LocationManager on Android. Foreground only.
        </Text>

        <Section title="PERMISSION" />
        <Line text={permission} />
        <Row>
          <Button label="Check" onPress={() => runPermission(getForegroundPermissionsAsync, describePermission)} />
          <Button label="Request" onPress={() => runPermission(requestForegroundPermissionsAsync, describePermission)} />
        </Row>
        <Row>
          <Button label="Check (alias)" onPress={() => runPermission(getPermissionsAsync, describePermission)} />
          <Button label="Request (alias)" onPress={() => runPermission(requestPermissionsAsync, describePermission)} />
        </Row>

        <Section title="LOCATION SERVICES" />
        <Line text={services} />
        <Row>
          <Button
            label="Check location services"
            onPress={() => runServices(hasServicesEnabledAsync, (on) => (on ? 'On.' : 'Off.'))}
          />
        </Row>

        <Section title="CURRENT POSITION" />
        <Line text={position} />
        <Row>
          <Button label={`Accuracy: ${accuracy}`} onPress={() => setAccuracy(next(accuracies, accuracy))} />
        </Row>
        <Row>
          <Button label="Get current position" onPress={() => current()} />
          <Button label="Within 10 s" onPress={() => current(10_000)} />
        </Row>

        <Section title="LAST KNOWN POSITION" />
        <Line text={lastKnown} />
        <Row>
          <Button label="Any" onPress={() => runLastKnown(() => getLastKnownPositionAsync(), describeLocation)} />
          <Button
            label="≤ 1 s old"
            onPress={() => runLastKnown(() => getLastKnownPositionAsync({ maxAgeMs: 1000 }), describeLocation)}
          />
          <Button
            label="≤ 20 m"
            onPress={() => runLastKnown(() => getLastKnownPositionAsync({ requiredAccuracy: 20 }), describeLocation)}
          />
        </Row>

        <Section title={`WATCH POSITION (${fixes} FIXES)`} />
        <Line text={watched} />
        <Row>
          <Button label={watching ? 'Stop watching' : 'Start watching'} onPress={() => setWatching(!watching)} />
        </Row>

        <Section title="COMPASS" />
        <Line text={heading} />
        <Line text={oneHeading} />
        <Row>
          <Button label={headingOn ? 'Stop heading' : 'Watch heading'} onPress={() => setHeadingOn(!headingOn)} />
          <Button label="Read once" onPress={() => runOneHeading(getHeadingAsync, describeHeading)} />
        </Row>

        <Section title="REVERSE GEOCODE" />
        <Line text={geocode} />
        <Row>
          <Button
            label={lastFix === null ? 'Phoenix, AZ' : 'The last fix'}
            onPress={() =>
              runGeocode(
                () => reverseGeocodeAsync({ latitude: coordinate.latitude, longitude: coordinate.longitude }),
                (addresses) =>
                  addresses.length === 0
                    ? 'Nothing there.'
                    : addresses
                        .map((address) => address.formattedAddress ?? [address.street, address.city].join(', '))
                        .join('\n') + (addresses[0]?.timezone === undefined ? '' : `\n${addresses[0].timezone}`)
              )
            }
          />
        </Row>

        <Section title="FAILURES" />
        {failure === '' ? null : <Line text={failure} />}
        <Row>
          <Button
            label="1 ms timeout (TIMEOUT)"
            onPress={() => runFailure(() => getCurrentPositionAsync({ accuracy: 'highest', timeoutMs: 1 }), describeLocation)}
          />
        </Row>
        <Row>
          <Button
            label="Negative timeout (FAILED)"
            onPress={() => runFailure(() => getCurrentPositionAsync({ timeoutMs: -1 }), describeLocation)}
          />
        </Row>
        <Row>
          <Button
            label="Latitude 100 (FAILED)"
            onPress={() => runFailure(() => reverseGeocodeAsync({ latitude: 100, longitude: 0 }), (a) => `${a.length} addresses?`)}
          />
        </Row>
        <Row>
          <Button label="Clear" onPress={() => setFailure('')} />
        </Row>
      </ScrollViewContent>
    </ScrollView>
  )
}

export function App() {
  return <LocationDemo />
}
