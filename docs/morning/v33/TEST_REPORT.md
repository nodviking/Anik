# Installed app test report, 2026-11-27

The app tested is `/Applications/TRINETRA.app` 3.3.0: Apple Silicon, signed ad hoc, built with `make app`.

**Results:** smoke test 17 of 17 passed; failure drills 6 of 6 passed; AI evaluation through the installed app 52/52 tool choices and 15/15 refusals.

## Smoke test (`desktop/test/smoke.mjs`)

| Check | Result | Time | Detail |
|---|---|---|---|
| app starts its own unit server and it answers /health | Pass | 3513 ms | port 50410 |
| requests without the session token are refused | Pass |  |  |
| local model is used | Pass |  | qwen3:8b on Ollama 0.40.18 |
| basemap is served from the app | Pass |  |  |
| first run import: every PS03 file matches MANIFEST rows and SHA-256 | Pass |  | 29 files |
| question 1 chooses common_contacts | Pass | 4903 ms | common_contacts by model |
| question 2 chooses dump_presence | Pass | 4 ms | dump_presence by router |
| question 3 chooses device_changes | Pass | 1022 ms | device_changes by model |
| question 4 chooses numbers_outside | Pass | 1719 ms | numbers_outside by model |
| question 5 chooses data_quality | Pass | 924 ms | data_quality by model |
| question 6 chooses dump_presence | Pass | 4 ms | dump_presence by router |
| question 7 chooses top_contacts | Pass | 1613 ms | top_contacts by model |
| export is allowed for the IO, and audited | Pass |  |  |
| co-travel finds 8107354926 on S1 route | Pass | 1142 ms |  |
| audit chain verifies | Pass |  | {"ok":true,"events":15} |
| window captures of Home, Analyse, Ask, Map, Board, Security | Pass |  | home, analyse, ask-chart, map, board, security |
| quitting the app stops its unit server | Pass |  |  |

Window captures: `app-home.png`, `app-analyse.png`, `app-ask-chart.png`, `app-map.png`, `app-board.png`, `app-security.png`.

## Failure drills (`desktop/test/drills.mjs`)

| Drill | Result | Time | Detail |
|---|---|---|---|
| Ollama stopped: Ask uses the labelled rule router | Pass |  | ai fallback, device_changes by router |
| Ollama back: Ask uses the local model again | Pass | 14614 ms | device_changes by model |
| unit server killed: the app restarts it | Pass | 2514 ms | same port, same token |
| offline: no connection leaves the machine (Wi-Fi could not be switched off from this session; checked by sockets instead) | Pass |  | 4 TCP sockets, 0 non loopback; No egress: no outbound connection attempted while serving the main endpoints. |
| relaunch: work and layouts from the last session are restored | Pass |  | first launch restored true, relaunch restored true |
| tampered original: the manifest check flags exactly the changed file | Pass |  | 02_cdr/airtel/9001472836_1.csv |

The Wi-Fi drill was done by listing sockets instead of switching Wi-Fi off. Switching it off would have cut the session running these tests. During a full tour (map, Ask through the model, board), every TCP socket of the app and its unit server was loopback, and the in-app no-egress check passed.

## AI evaluation through the installed app (`desktop/test/eval.mjs`)

All 67 questions were sent to `POST /ask` on the unit server the installed app started. The path is the guard, then `qwen3:8b` on the local Ollama, then the router on failure.

| | |
|---|---|
| Tool choice | 52/52 |
| Refusals | 15/15 |
| False refusals | 0 |
| Answer time | median 1677 ms, p95 5595 ms, max 11001 ms |
| Misses | 0 |

## Start-up

- **First launch:** about 16 seconds. macOS scans the new binaries before running them the first time.
- **Later launches:** the unit server answers in 1 to 7 seconds; the smoke test measured 3513 ms from launch to a healthy server.
