# TRINETRA desktop app (macOS)

## Build and install

```sh
make app            # Apple Silicon .app and .dmg, signed ad hoc for local use
make install-app    # copies it to /Applications and clears the quarantine attribute
```

`make app` runs these steps in order:
1. Builds the web app.
2. Freezes the FastAPI unit server with PyInstaller (one-folder build, `desktop/build-sidecar.sh`).
3. Compiles the Touch ID helper (`desktop/touchid/touchid.swift`).
4. Builds the Tauri shell in `desktop/src-tauri`.

The bundle is built in `~/Library/Caches/trinetra-build`, outside the synced Desktop folder. macOS File Provider adds Finder attributes to files under the Desktop, and `codesign` rejects those. The bundle is then cleaned, signed ad hoc, verified (`codesign --verify --deep --strict`) and packed into a DMG with `hdiutil`.

## Architecture

- **Shell.** Tauri v2 with the React build as the frontend.
- **Unit server.**
  - The frozen FastAPI server ships as an app resource (`Contents/Resources/sidecar/`).
  - On launch the shell chooses a free loopback port and a 256-bit session token. It starts the server bound to `127.0.0.1` with both, waits for `/health`, and only then opens the window. The page receives the port and token through an initialization script.
  - When the server stops, the shell restarts it on the same port and token and the page shows a short notice. On quit the shell stops it.
  - Logs go to `~/Library/Logs/in.trinetra.app/unit-server.log`.
- **Session token.** The server refuses every request without the token, so no other process on the Mac can drive the API. Map tiles and fonts are the exception: they are reference data, not case data.
- **Data.**
  - The PS03 dataset ships inside the app and is imported on first run through the real pipeline. Originals are hashed at receipt and checked against `MANIFEST.csv`.
  - The officer's work (boards, findings, reports, Ask threads, layouts, the audit log) is saved by the webview in its own storage under the app's data container. It is restored on the next launch.
- **Map.** The offline basemap (`corridor.pmtiles` and its fonts) ships as a resource. The bundled unit server serves it with range requests.
- **Local AI.** Ollama is not bundled.
  - On launch the app checks `127.0.0.1:11434` for `qwen3:8b` and warms it.
  - When Ollama is missing or stopped, Ask uses the labelled rule router and the Home AI card shows the command to run.
- **Unit server mode.** Connecting to a unit server instead of the local server uses mutual TLS with the device certificate from the Keychain, through the existing proxy (`ops/proxy`). This build ships local-only mode.

## Desktop security

- **Capabilities are denied by default.** The main window may use the app's own commands (`touch_id`, `save_export`) and the save dialog, nothing else. No remote URL loads in the webview.
- **Content Security Policy:** `default-src 'self'`; connections only to the app and `http://127.0.0.1:*`; workers from blob URLs for the map.
- **Release builds** have no developer tools.
- **App lock.**
  - The app locks after 15 minutes idle, and when the screen locks (the shell watches `CGSSessionScreenIsLocked`).
  - Unlock with the officer password, or with Touch ID through LocalAuthentication (`touchid` helper; the system password is the fallback).
- **Exports** go only through the macOS save dialog. Each one is audited by the page that makes it.
- **No egress.** The no-egress check runs in the bundled server: every outbound socket is blocked and recorded while the main endpoints are served. The Security page shows the result.

## Signing for distribution (later)

Ad hoc signing is for this Mac only. To distribute:
1. Sign with a Developer ID Application certificate. Set `bundle.macOS.signingIdentity` and drop `--no-sign` and the ad hoc step in `make app`.
2. Enable the hardened runtime (`--options runtime`) for every Mach-O, including the PyInstaller bundle and the `touchid` helper.
3. Notarise with `xcrun notarytool submit TRINETRA.dmg --keychain-profile <profile> --wait`, then `xcrun stapler staple TRINETRA.dmg`.
4. Check it with `spctl -a -vv /Applications/TRINETRA.app`, which should report "accepted, source=Notarized Developer ID".

## Testing the installed app

`tauri-driver` does not support macOS, so the installed app is tested in three layers:

1. **Frontend and backend.**
   - The Playwright tools (`web/tools/*.mjs`) run against the web build.
   - `desktop/test/eval.mjs` sends the 67 evaluation questions to the frozen server that the installed app started.
2. **Smoke test.** `node desktop/test/smoke.mjs docs/morning/v33` does the following:
   - Launches `/Applications/TRINETRA.app` with `TRINETRA_TEST=1`.
   - Finds the server through the port file the app writes. It contains the token only in a test launch.
   - Runs the API journey.
   - Captures Home, Analyse, Ask, Map, Board and Security with `screencapture -l` while the page runs its test tour, then quits.
3. **Failure drills.** `node desktop/test/drills.mjs docs/morning/v33` covers:
   - Ollama stopped and back.
   - The unit server killed.
   - Offline use.
   - Relaunch persistence.
   - A tampered original.
