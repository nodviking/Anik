# Visual notes for TRINETRA

Written before UI code. Sources: the five files in `refernce/`, the site storeenv.app, PDF Chapters 10 to 16, and the owner's instruction to use maroon and cream with motion.

## Colour decision (owner override)

The build prompt names navy `#1F3A68` as the accent and `#F7F5EF` as paper. The product owner asked for maroon and cream. The two-family rule stays: Ink plus one accent.

| Token | Value | Use |
|---|---|---|
| Ink 100 | `#161616` | Text, top bar, subject cards |
| Ink 65 | `rgba(22,22,22,.65)` | Secondary text |
| Ink 30 | `rgba(22,22,22,.30)` | Rules and borders |
| Ink 8 | `rgba(22,22,22,.08)` | Table headers, quiet fills |
| Accent 100 (maroon) | `#6B1426` | Primary buttons, selection, links, values asked about |
| Accent 12 | `rgba(107,20,38,.12)` | Selected rows, active navigation |
| Accent 7 | `rgba(107,20,38,.07)` | Banner fill |
| Paper (cream) | `#F4EEE2` | Page background |
| Card | `#FFFDF8` | Cards and inputs |

No other hues anywhere: no red alarms, no amber, no green, no gradients. Maroon is the accent only, never an error colour. Errors use bold text plus an icon with a label.

## Per reference

### 1. `9a7830b3...jpg` (Cardiology dashboard, Ron Design)
Take:
- A horizontal timeline rail across the top of content with month markers and vertical drops into cards. Used for F4 timeline lanes and K3 requisition steps.
- Large light numerals with small unit labels beside them ("89 bpm", "100/67"). Used for the five counts on C3 and B1 numerals: value large, unit in 13 px Ink 65.
- Tabs sitting directly on the title line, small labels above values ("Diagnosis", "Heart Rate").
- Thin connector lines with right-angle elbows from rail to cards. Used on boards (straight lines only).

Do not take:
- Fluorescent yellow markers, red and green trend arrows, the portrait photo, pill tabs everywhere, the dark bezel frame, 24 px+ rounded corners. Pills are allowed only for filter chips.

### 2. `b38e8270...jpg` (BEE-BOT OS board)
Take:
- Three-column working layout: project list on the left, canvas in the middle, activity feed on the right. Matches global nav, content, side panel.
- Board toolbar as a row of labelled tools above the canvas, with undo, redo and zoom on the right.
- Sticky note card with a checklist, used as the officer note card on H2.
- Git-branch style progress line with labelled nodes. Used for H3 versions and I-series report status.
- Right-side activity feed with time, actor and one line. Used for C3 recent activity and C10.

Do not take:
- Pastel multi-colour cards (green, orange, purple), 3D emoji icons, photo thumbnails, the desert wallpaper, the dock of app icons, heavy shadows, Chinese decorative fonts.

### 3. `30801cc0...webp` (Welcome home sign-in)
Take:
- Split sign-in: form on the left half of a large rounded paper card, a full-height panel on the right.
- The maroon colour itself as the brand surface, and the filled maroon primary button.
- Generous vertical whitespace around a short form with large 44 px+ fields.

Do not take:
- The gradient blob artwork (banned: gradients, abstract blobs). The right panel becomes a flat maroon panel with the legal notice in cream text and the product name in the condensed display face.
- Emoji house icon, social sign-in buttons, "Welcome home" copy, pill-shaped inputs, "Remember for 30 days".

### 4. Video "Meet the people behind the work" (hanging ID cards)
Take:
- Cards hung from a thin rule with short drop lines. This is the structure for subject cards on the drafted board: subjects in a row at the top, a rule above them, lines dropping to shared numbers.
- Small uppercase meta labels on each card (role, number) and a footer line with a single action.
- Two-line heading where the second line is in the accent colour. Used once for the sign-in hero and the dashboard greeting date line.
- Card flip on click to show detail. Converted to: selecting a card opens the inspector panel, no 3D flip.

Do not take:
- 3D cartoon avatars, holographic iridescent card, swinging physics, QR codes.

### 5. Video "Ask the pond" (assistant input)
Take:
- A single wide question box centred under a short heading, with keyboard hints in small mono ("esc clear, enter ask").
- Suggested questions as quiet outline chips under the box.
- Light square grid behind the content. Used as the board canvas grid and the G1 background.

Do not take:
- Pixel-art koi, red and gold pixels, floating animation, playful copy ("they'll make room").

### 6. storeenv.app
Take:
- Numbered section labels (01, 02, 03) in small mono above section titles. Used on C2 steps, help articles, D7 certificate sections, and H1 drafting rules.
- Stats row of four large figures with labels. Used on C3 counts and D1 file summary.
- Terminal-style mono blocks with a prompt character for method lines and hashes.
- Comparison tables with thin rules.
- The arrow "↗" on links that leave the current page context.
- Short, plain headlines with one idea each.

Do not take:
- Mascot, marketing voice ("it's free"), "Get started" CTAs.

## Editorial character (from the build prompt)

- Paper background, cards on near-white, 1 px Ink 30 rules.
- Bebas Neue only for: case title in the case strip, sign-in hero, dashboard numerals.
- Lists as ruled tables with small uppercase 13 px labels (English only; Hindi labels are not uppercased).
- Asymmetric grid: narrow 4-column text column beside an 8-column content column on overview pages.
- Large numerals for key counts.

## Motion (owner asked for animation, spec asks for calm)

Resolved as quiet, functional motion only:
- Content enters with a 160 ms fade and 6 px rise; list rows stagger by 18 ms, capped at 12 rows.
- Side panel slides 24 px from the right in 180 ms. Dialogs fade and scale from 0.98.
- Link underline grows from left on hover (120 ms).
- Board lines draw in once when a board is drafted.
- No looping, no auto-playing animation, nothing that pulses for attention.
- `prefers-reduced-motion` and the B7 preference "Reduce motion" turn all of it off. The preference defaults to the OS setting.

## Revision 2: storeenv.app layout language (owner request, 26-11-2026)

The owner found the first pass too plain and asked to follow storeenv.app closely. Taken from a direct look at the site (screenshots and computed styles):
- Soft page (`#efebe3`) with large rounded sheets (24 to 28 px radius); content sits on a near-white sheet, the case strip and hero blocks on black sheets.
- Floating, translucent, rounded top nav with a black pill for the officer menu and a maroon orb.
- Type: Inter for text, Inter Tight for headings with tight negative tracking (about -0.04em at display sizes), JetBrains Mono for numbers, IMEI, hashes and code. All bundled with the app; Fira and Bebas Neue were removed.
- Pill buttons; the primary button is a black pill with a small maroon dot. Pill tabs on a grey track.
- Eyebrow labels with a maroon dot above page titles ("• Case overview").
- Stat cards as rounded tiles; one tile per row may be maroon (needs attention) or black (main figure).
- Black rounded code blocks with a tinted `$`, used for method lines of assistant answers.
- Reveal motion: opacity, 6 px blur and 14 px rise over 800 ms on cubic-bezier(0.2, 0.7, 0.2, 1), staggered 60 ms. Reduce motion turns it off.
- Sign-in: one black hero sheet with the oversized "Trinetra." wordmark and a maroon dot, the form as a white card on the right, like the storeenv command card.

Kept from the spec: two colour families only (Ink and maroon on cream), no gradient artwork (storeenv's orange gradient hero became a flat black sheet with a dot grid), text labels on every button, 13 px minimum type, 40 px minimum targets.
