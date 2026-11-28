# Prompt: StoreEnv landing hero for ANIK

Paste everything below the line into a new Claude Code session opened in this repository.

---

Build the ANIK front door (the sign-in route `/login`, `web/src/routes/A1-sign-in.tsx`, plus `AccessLayout` in `web/src/shells/Shells.tsx`) in the exact visual language of the storeenv.app landing hero. Copy the UI and UX, not StoreEnv's features or words. Work on the current branch, in small conventional commits, each logged in PROGRESS.md.

## Layout, top to bottom

1. **Top bar** on the grey page (`--bg`), 1440 px wide container, 24 px side gutter:
   - Left: the ANIK mark (`Logo` from `web/src/shell/Rail.tsx`, 32 px), the word "ANIK" in Inter Tight 22 px bold, and a small outlined pill "Unit edition" (orange text, orange hairline border, `--accent-soft` fill, uppercase, letter-spacing 0.08em, 12 px).
   - Centre: text links "Home", "How it works", "Security", "Help", "Changelog". The current one is orange with a 2 px orange underline 8 px below the text.
   - Right: a black pill button "Sign in" with a 28 px orange circle at its right end holding a white ↗ arrow.
2. **Hero card**, full width, 28 px under the bar, radius 32 px, about 1300 px tall on a 900 px viewport (it may scroll):
   - Background: `--hero-bg` from tokens.css. Extend it into a softer, larger diagonal orange glow running from the upper middle to the lower left on near black, like a light leak. Add any new colours to `web/src/styles/tokens.css` only; the copy gate fails on colour literals anywhere else.
   - Top right, in white at 78% opacity, 20 px: one short line, for example "Works on this machine, with or without the network."
   - Bottom left: one sentence, 22 px, white at 85%, max 640 px wide, with the first word "ANIK" in orange, for example "ANIK reads call records, tower dumps and IPDR on this machine, so nothing about a case leaves the station."
   - Under it, the wordmark "ANIK" in Inter Tight bold at clamp(140px, 22vw, 340px), letter-spacing −0.06em, line-height 0.85, pure white, followed by an orange circular full stop as large as an x-height. This is the single loudest element on the page.
   - Bottom right, overlapping the wordmark's row: a white card 420 px wide, radius 22 px, 12 px padding:
     - A full-width orange button (`--accent-btn`, 52 px tall, radius 14 px), "Sign in to your unit →". It opens the existing sign-in form.
     - Four rows below it. Each row has a title in JetBrains Mono 15 px semibold, ink, a description in Inter 14 px, `--ink-3`, and a → arrow on the right. The row background turns `--surface-2` on hover and focus.
       - `anik ask`: Questions in English, Hindi or Hinglish
       - `anik analyse`: Common numbers, co-travel, tower dumps
       - `anik board`: Pin evidence and draw the links
       - `anik report`: A Section 63 pack with every source row
3. **Sign-in form**: when "Sign in to your unit" or the top bar "Sign in" is pressed, the white card flips in place (200 ms ease-out; no animation when Reduce motion is set) into the existing Officer ID and password form, with the same fields, validation, second factor flow and legal line. Keep every existing test id and label so `web/tools/shot.mjs` and `web/tools/flows.mjs` still pass. Escape returns to the four rows.
4. **Below the hero** (scroll): the existing "Authorised use only. Every action is recorded." line, centred, 13 px, `--ink-3`.

## Rules

- Tokens only (colours, radii, fonts) from `web/src/styles/tokens.css`. Fonts: Inter, Inter Tight for display, JetBrains Mono for command rows.
- Never show the same thing twice on one screen. One logo, one "Sign in" entry once the form is open (hide the top bar button then), one wordmark.
- Copy gate (`npm run check:copy`): no dashes as punctuation, no exclamation marks, no emoji, no marketing words ("free", "powerful", "seamless"), no if-then sentences.
- Accessibility: one h1 (the wordmark, with `aria-label="ANIK"`), visible focus rings, white text at least 4.5:1 on the darkest part of the glow, the whole hero usable by keyboard.
- Phone width: the card stacks under the wordmark, 16 px gutter, no horizontal scroll, and the wordmark scales down with clamp.
- Offline: no remote images or fonts. The glow is pure CSS gradients.

## Done when

- `npm run verify`, `node tools/navcheck.mjs`, `node tools/hierarchy.mjs RJ-CYB-2231` and `node tools/axe.mjs RJ-CYB-2231` pass with no serious or critical issues.
- Screenshots at 1440×900 and 390×844 are saved under `ss/` and compared side by side with the storeenv.app hero. The spacing, the wordmark scale and the card position match.
- PROGRESS.md has one line per commit.
