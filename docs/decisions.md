# Decisions

Choices made where the v3 build prompt left room, written for a 45 year old officer on a station desktop.

1. **Folder names.** The prompt names `frontend/` and `backend/`. The working app lives in `web/` and is kept there to avoid breaking the build, Docker files and tools. The Python services go in `backend/`. Design tokens stay in `web/src/styles/tokens.css`; the shell lives in `web/src/shell/`.
2. **Colour.** The v3 prompt replaces the earlier red-brown and cream theme with the StoreEnv grey, white and orange. The old accent values are removed and the copy gate fails on them.
3. **Colour literals.** Only `tokens.css` holds colour values. SVG uses `var(--token)` in presentation attributes; MapLibre paint and canvas read resolved values through `src/design/colors.ts`.
4. **Section panel preference.** Whether the panel is open is kept in browser storage per officer. It is a UI convenience and holds no record data.
5. **Inbox placement.** Inbox is a rail item and also appears in the Home section panel, so the Home panel stays the place for daily work.
6. **Records check and playbooks** sit under a "Tools" group in the Home panel; the prompt does not give them a home.
7. **Reference data for IO and AN.** Cell towers, operator formats and number ranges are read-only reference lists that IO and AN can open, so they appear in Settings under a "Reference" group for those roles.
