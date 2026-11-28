# Automation demo, 3 minutes

Setup, before the audience arrives:

```
make demo-automation      # unit server on a separate demo state, and the web app on http://localhost:5173
```

The demo state seeds CR-2026-0214 without two PS03 files, which you will drop in by hand:

- `data/ps03/02_cdr/jio/LEA20261003094512870114_VVM_86617960298290_2119.csv` (the IMEI-wise CDR)
- `data/ps03/05_tower_dump/airtel/404_70_1402_164110430_05.csv` (one tower dump)

Sign in as `RJ-CYB-2231` (password `Anik@2026`, training code on screen). Open a Finder window on `backend/data/demo-intake/CR-2026-0214`.

| Time | Do | Say |
|---|---|---|
| 0:00 | Case CR-2026-0214, **Evidence**, tab **Intake folder**. | "Operators send exports; we drop them into this folder. No mapping, no clicks." |
| 0:15 | Copy the IMEI-wise CDR into the intake folder (or add it through **Add evidence**: the same job runs). Within about 10 seconds it appears as **Imported automatically**. Open its row: chain of custody, both hashes. | "Same pipeline as Add evidence: hash, write-once copy, saved format, every date checked. Anything unknown would wait here instead." |
| 0:45 | **Overview**, card **What changed**: "New SIM 7023849156 in the handset of S6 ..." with its citation. | "Every new dataset version is analysed again. Each line names its query, its version and its rows." |
| 1:05 | Bell: the refresh and the **Case briefing**. Open **Ask**: the briefing is the first item, marked Prepared automatically. Press **Ask about this** on one line. | "The briefing is written from query results only, through the same validator as Ask. The model only chooses the order." |
| 1:30 | Subject **S1**: press **Watch** and give the reason "Followed the hand over route". Then copy the tower dump file into the intake folder. | "Watchlists check every new version, in every case." |
| 1:55 | Bell and Inbox: **Watchlist hit: Number 9001472836 appears in ... records**. | "A member gets the records. An officer outside the case only learns that it appears elsewhere." |
| 2:10 | **Requisitions**, section **Drafted automatically**: the draft for 7023849156, "Drafted automatically from New SIM 7023849156 ... Check before submitting." Press **Open as requisition**. | "Automation drafts. It never sends, never submits, never fills the authority or the signature." |
| 2:30 | **Findings and reports**, finding F-02: the three checks, then **Verify finding**. The toast says the originals were rechecked. Open **Section 63**: the hash recheck is attached; the certifying officer and signature are still empty. | "A person verifies. A person signs. Automation only rechecks the hashes and keeps the drafts current." |
| 2:50 | **Case settings, Automation**: last runs, and **Pause all automation for this case**. | "Every automatic step is audited, can be paused per case, and opens its job record from the Automatic tag." |

Reset for the next run: stop `make demo-automation`, then rename `backend/data/demo-state` (or delete it) and empty `backend/data/demo-intake`.
