# nitro-ui-location

`package/` is the published npm package; `example/` is a NitroUI app that uses it.

## Layout

- `package/src/Location.nitro.ts` and `package/src/types/`: the Nitro spec. `package/src/index.ts`: the public API (plain Promises and callbacks).
- `package/ios/`: Swift (`HybridLocation`, `LocationPermission` and helpers). `package/android/src/main/java/com/margelo/nitro/nitroui/location/`: Kotlin.
- `package/nitrogen/generated/`: generated bindings. Committed and shipped; never edit by hand.
- `package/nitro.json`: cxxNamespace `nitroui::location`, Swift module `NitroLocation`, Kotlin package `com.margelo.nitro.nitroui.location`.
- `package/android/build.gradle`: extra Android dependencies (`androidx.core` for `LocationManagerCompat`), applied by NitroUI to its runtime library.

## Regenerate nitrogen

After changing the spec or `nitro.json`:

```sh
cd package
bun install
bun run specs        # nitrogen . --out nitrogen/generated
bun run typecheck
```

Commit the regenerated `nitrogen/generated/`.

## Example app

The example depends on `"nitro-ui-location": "file:../package"`. Bun copies a `file:` dependency, so reinstall after changing the package:

```sh
cd example
rm -rf node_modules/nitro-ui-location && bun install   # runs nitro-ui prepare
bun run typecheck
bun run nitro-ui ios --build-only
bun run nitro-ui android --build-only
```

Native builds are large (about 13 GB). Remove `example/.nitro/build`, `example/.nitro/android`, `example/android/app/build`, `example/android/.gradle`, `example/ios/build` and the `LocationExample-*` DerivedData folder when done.

## Checks before a release

- `bun run typecheck` in `package/` and `example/`.
- Both native builds pass.
- `npm pack --dry-run` in `package/` lists the spec, `src/index.ts`, `ios/`, `android/`, `nitrogen/generated/`, `nitro.json`, `Package.swift`, `README.md` and `LICENSE`, and nothing else.
- `package/README.md` is a copy of the root `README.md`.
