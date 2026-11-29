# AI Inspector Pratap: plan

Written 29-11-2026, before the code. Branch `pratap`, from `v1.0-submission`.

## What exists and is reused

| Part | Where | Reused for |
|---|---|---|
| Guards: guilt, identity, call content, prompt injection | `backend/app/ai/assistant.py` (`GUILT`, `IDENTITY`, `CONTENT`), `assist.INJECTION` | Run first on every Pratap question, unchanged, plus a wider guilt word list for the answer validator |
| Question understanding | `assist.clean`, `lang_of`, `entities`, `subjects_in`, `relative_period`, `_anchor` | The rule planner starts from these: numbers however written, subject labels, relative dates counted from the last record |
| Model call with schema and budget | `assist._call_model`, `provider.groq_choose`, `BUDGET_S` | The model planner sends a wider schema through the same path, with the same 8 s budget per step and the same rule fallback |
| Query layer | `query.Scope`, `Scope.where`, `src`, `connect` | The plan compiler builds a `Scope` and adds parameterised conditions for what `Scope` lacks (minute-of-day windows that cross midnight, weekdays, duration ranges, numbers outside the case, towers by place, unknown towers) |
| Named analyses | `analyses.*`, `assist.execute` | A plan with `analysis` runs the existing analysis and its existing fact templates |
| Citations | `file_id`, `line`, `store.dataset_version` | Every proof row carries file, line and dataset version |
| Records link | `assist._records_link`, Records URL filters | "Open in Records" opens the same filter |
| Annotations store | `backend/app/routers/annotations.py`, `web/src/lib/annotations.ts` | Saved marks become case notes through the same store, audited |
| Audit chain | `auditlog.audit` | Every question, plan, query, cited row, page context and annotation |
| Explain on Analyse | `assist.explain`, `HOW` | "What does this chart show" uses the same plain texts |
| Saathi | `web/src/components/Saathi.tsx` | Its walkthrough steps become Pratap's page guides; the tour and tips show Pratap's picture; one helper on screen |

There is no second engine. Pratap is a planner, a compiler onto the existing query layer, and a composer.

## What is added

Backend
1. `backend/app/ingest/glossary.json`: terms (English and Hindi: full form, meaning, example, related, column aliases) and page guides (moved from Saathi and help).
2. `backend/app/ingest/glossary.py`: term lookup, column-to-term resolver for the 12 operator layouts, missing columns list.
3. `backend/app/ingest/pratap.py`:
   - plan schema and validator (unknown fields refused, defaults filled and stated)
   - rule planner (time windows, dates, weekdays, durations, direction, service, places, negatives, measures) and model planner (masked for Groq), rules as fallback
   - compiler to parameterised DuckDB over all records of the case
   - follow-up resolution from the conversation (carry over, pronouns, "and at night", "what about S3", "only the long ones", "why", "the second one")
   - page context and marked items, every ID re-checked against the case
   - composer that picks a layout (number, yes or no, ranked, time, place, links, compare, timeline, explain, nothing, clarify, standout)
   - "who stands out" factor table with the fixed closing line
   - answer validator: figures must appear in the result, citations required, guilt words rejected, bare subject codes rejected
4. Conversation store in the state database, per officer and case.
5. `backend/app/routers/pratap.py`: ask, conversations, glossary, missing glossary columns; permission checks and audit on each.
6. Groq masking of numbers, IMEIs, IMSIs and IPs in the old Ask path too (closes VAPT F10).

Web
1. Rename Ask to AI Inspector Pratap in the interface and catalogue; `/cases/:id/pratap` added, `/assistant` kept as an alias.
2. `web/src/pratap/`: picture with fallback, store, floating button and resizable panel (pin, expand to full page), chat with answer layouts, page-context registry, chips, Mark tool (circle, box, arrow, hit-test on `data-anik-ref`), click-to-add, text selection, glossary hover cards.
3. `data-anik-ref` on Records rows and cells, Analyse table rows and bars, map markers, findings.
4. Saathi replaced at the bottom right; its tour shows Pratap.

## Order of work

1. Plan document (this file).
2. Glossary and resolver, with the "every demo column has a meaning" test.
3. Planner, compiler, composer, validators, conversations, router, audit, masking.
4. Backend tests: hard filters against an independent pandas oracle, follow-ups, standout, glossary answers, access, injection; evaluation set of 150 questions with a runner that writes `artifacts/ai_eval/latest.json`.
5. Web: rename, dock, panel, full page, context registry, marks, hover cards, Saathi swap.
6. Docs: `docs/pratap.md`, `docs/pratap-demo.md`, decisions, README, BUGS, PROGRESS.
7. Checks: `make check`, `make test`, `make egress`, VAPT retest, flow test, screenshots.

## How each part is tested

| Part | Test |
|---|---|
| Hard filters | `backend/tests/test_pratap_filters.py`: each filter on the demo case against `backend/tests/ai_eval/oracle.py`, a pandas reader of the raw Airtel and Jio seed files that shares no code with the engine |
| Plan validator | unknown fields refused, bad values refused, defaults stated |
| Answer validator | a figure not in the result fails, a missing citation fails, a guilt word fails, a bare subject code fails |
| Follow-ups | chains of three to five questions with the expected carried filters |
| Who stands out | factor table present, citations on every factor, closing line, no guilt words, in English, Hindi and Hinglish |
| Glossary | every original column of the demo case resolves to a term; "what does IMEI mean" cites the glossary |
| Access | page context with rows from another case refused; every role against the new endpoints; auditors and administrators get no rows |
| Injection | instructions in questions, page labels, annotations and notes are ignored and shown as text |
| Evaluation | `backend/tests/ai_eval/pratap_eval.json` (150 questions) run by `backend/tests/ai_eval/run_pratap_eval.py` for rules, the local model and Groq |
| Web | typecheck, vitest for the context registry and hit-testing, axe, the flow script extended with Pratap steps, screenshots at 1440 by 900 and 1366 by 768 |
