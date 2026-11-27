# StoreEnv patterns in TRINETRA

## Sources

- **Screenshots.** Taken on 27-11-2026 from the public pages of storeenv.app: `landing.png`, `login.png` and `app.png`. `app.png` is the 404 empty state.
- **Not captured.** Projects, Invitations, Organizations and Settings > Profile redirect to the sign-in page, so they need the owner's account to capture. The patterns for those screens below come from the owner's screenshots described in the v3.1 and v3.3 prompts.
- **Tokens.** Read from the public stylesheet (`:root[data-theme="light"]`) and copied into `web/src/styles/tokens.css`:

| StoreEnv token | Value | TRINETRA token |
|---|---|---|
| `--bg` | `#efefed` | `--bg` (same) |
| `--surface` | `#fff` | `--surface` |
| `--surface-2` | `#f4f4f3` | `--surface-2` |
| `--line` | `#e6e5e2` | `--border` |
| `--text` | `#0a0a0a` | `--ink` |
| `--text-2` | `#3a3a3a` | `--ink-2` |
| `--muted` | `#74746f` | Not copied. `--ink-3` stays `#66665f`, because `#74746f` on `--bg` is below 4.5:1. |
| `--accent` | `#ff5a1f` | `--accent`. The button, ink, soft and line shades are derived in OKLCH by `src/design/accent.ts`. |
| `--danger` | `#dc2626` | `--danger` |

## Patterns

| StoreEnv pattern | TRINETRA screen and component |
|---|---|
| Content area on `--bg`; white cards float with 16 to 24 px gaps | Every page (`.content` is transparent; `.panel`, `.tablewrap`, `.wcard`, `.library`, `.answer` are cards) |
| Sidebar header: logo, product name, collapse icon | `ProductHead` in `src/shells/Shells.tsx`, on Home, Settings and Help |
| Sidebar search with the `⌘K` hint | `SideSearch`, which opens the command palette |
| Active item: black pill, white label, accent icon | Section panel rows (unchanged) |
| Primary action: filled accent pill at the top right of the header | New case, Add files, Ask, Resolve, Build pack |
| The same accent pill in the sidebar footer | `SideFoot` "+ New case" on Home |
| Count badges: small rounded square with a 1 px border | `.tabs .count`, `.libnav .n`, tray tabs |
| Bell: white circle floating at the top right | `.bell` |
| Library card: title, "+", search, All/Owned/Shared pill, rows with counts | Cases page Library |
| Folder card with a label sheet, owner initials, name and meta under it | `src/components/CaseFolder.tsx` |
| Dashed "+ New" card at the end of a grid | Cases grid (`NewCaseFolder`) |
| Grid/List segmented pill at the right of a section heading | Cases "Folders" |
| User block in the sidebar footer: avatar, name, status line with a lock | `OfficerBlock`: initials, name, "Device verified" with a shield; opens Security |
| Section heading inside content: 34 px bold, tight | `.sechead` ("Folders") |
| 404 and empty states: centred, small code, one sentence, two or three links | `/404` page and `Empty` |
| Settings: eyebrow, huge title with an accent full stop, grey subtitle, grouped fields | `PageHead` on every page |
| Pages whose sidebar only repeats on-page filters have no sidebar | Cases, Boards, Inbox (`noPanel`) |
