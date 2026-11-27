.PHONY: certs check test e2e egress maps dev unit ai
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
unit:
	cd backend && .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
# Is the local model reachable and answering? Prints the unit health and routes one question through the model.
ai:
	@curl -s -m 5 http://127.0.0.1:8000/api/health | python3 -c "import sys,json; h=json.load(sys.stdin); m=h['model']; print('AI mode:', h['ai'], '| Ollama', m.get('version'), '| model', m['model'], 'installed' if m['installed'] else 'NOT installed (run: ollama pull ' + m['model'] + ')')"
	@curl -s -m 120 -X POST http://127.0.0.1:8000/api/cases/CR-2026-0214/route -H 'content-type: application/json' -H 'X-Officer-Id: RJ-CYB-2231' -d '{"question":"Kya kisi ne phone badla?","use_model":true}'; echo
