.PHONY: certs check test e2e egress maps dev dev-training unit ai app install-app demo-automation
certs:
	sh ops/pki/make-dev-certs.sh
check:
	cd web && npm run typecheck && node tools/lint-copy.mjs
	backend/.venv/bin/ruff check backend scripts ops/proxy && cd backend && .venv/bin/mypy app
test:
	cd web && npm test
	cd backend && .venv/bin/python -m pytest -q
egress:
	backend/.venv/bin/python scripts/no_egress_check.py
e2e:
	cd web && node tools/flows.mjs ./.e2e-out
maps:
	sh ops/maps/fetch.sh
# Development: the FastAPI unit server (talks to the local Ollama) and the web app together. Ctrl C stops both.
dev:
	@curl -s -m 2 http://127.0.0.1:11434/api/version >/dev/null || echo "Ollama is not running: Ask uses the template router. Start the Ollama app or run: ollama serve"
	@trap 'kill 0' INT TERM; (cd backend && .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000) & (cd web && npx vite --port 5173) & wait
# v4 demo: a separate state (backend/data/demo-state), seeded without two PS03 files that the demo drops into
# backend/data/demo-intake/CR-2026-0214 by hand. See docs/automation-demo.md.
DEMO_HOLD = LEA20261003094512870114_VVM_86617960298290_2119.csv,404_70_1402_164110430_05.csv
demo-automation:
	@echo "Demo state: backend/data/demo-state; intake folder: backend/data/demo-intake/CR-2026-0214"
	@trap 'kill 0' INT TERM; (cd backend && ANIK_STATE_DIR=data/demo-state ANIK_INTAKE_DIR=data/demo-intake ANIK_DEMO_HOLDBACK=$(DEMO_HOLD) .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000) & (cd web && npx vite --port 5173) & wait
# Training: offline sign-in aids, the training password and code on the sign-in pages, and the in-page training
# data. Never for a real deployment; `make dev` and production builds run with it off.
dev-training:
	@trap 'kill 0' INT TERM; (cd backend && ANIK_TRAINING_MODE=1 .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000) & (cd web && ANIK_TRAINING_MODE=1 npx vite --port 5173) & wait
unit:
	cd backend && .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
# Is the local model reachable and answering? Prints the unit health and routes one question through the model.
ai:
	@curl -s -m 5 http://127.0.0.1:8000/api/health | python3 -c "import sys,json; h=json.load(sys.stdin); m=h['model']; print('AI mode:', h['ai'], '| Ollama', m.get('version'), '| model', m['model'], 'installed' if m['installed'] else 'NOT installed (run: ollama pull ' + m['model'] + ')')"
	@curl -s -m 120 -X POST http://127.0.0.1:8000/api/cases/CR-2026-0214/route -H 'content-type: application/json' -H 'X-Officer-Id: RJ-CYB-2231' -d '{"question":"Kya kisi ne phone badla?","use_model":true}'; echo
# Desktop app (Apple Silicon): the web build, the frozen unit server, the Touch ID helper, then Tauri. The bundle is
# built outside the synced Desktop folder (File Provider adds Finder attributes that codesign rejects), then cleaned,
# signed ad hoc, and packed into a DMG.
APPDIR = $(HOME)/Library/Caches/anik-build
APPBUNDLE = $(APPDIR)/target/aarch64-apple-darwin/release/bundle/macos/ANIK.app
app:
	cd web && npx vite build && rm -rf dist/maps
	sh desktop/build-sidecar.sh
	cd desktop/touchid && swiftc -O touchid.swift -o touchid
	cd desktop && CARGO_TARGET_DIR=$(APPDIR)/target npx tauri build --target aarch64-apple-darwin --bundles app --no-sign
	xattr -cr "$(APPBUNDLE)"
	codesign --force --deep --options runtime -s - "$(APPBUNDLE)"
	codesign --verify --deep --strict "$(APPBUNDLE)"
	rm -f "$(APPDIR)/ANIK_3.3.0_aarch64.dmg"
	hdiutil create -volname ANIK -srcfolder "$(APPBUNDLE)" -ov -format UDZO "$(APPDIR)/ANIK_3.3.0_aarch64.dmg"
	@echo "App: $(APPBUNDLE)"; echo "DMG: $(APPDIR)/ANIK_3.3.0_aarch64.dmg"
# Copies the local build into /Applications and clears the quarantine attribute (local, ad hoc signed build).
install-app:
	rm -rf /Applications/ANIK.app
	ditto "$(APPBUNDLE)" /Applications/ANIK.app
	codesign --verify --deep --strict /Applications/ANIK.app
	xattr -dr com.apple.quarantine /Applications/ANIK.app || true
