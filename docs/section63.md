# Section 63 BSA pack

Bharatiya Sakshya Adhiniyam 2023, Section 63(4), needs a certificate in the Schedule format for electronic records: Part A by the party producing the record, Part B by an expert. TRINETRA prepares drafts only. One line at the top of the page says so.

- **System fields are filled and locked with their source:** file names, sizes, SHA-256 values, algorithm, dates received, senders, authority, system and station used, chain of custody from the audit log, dataset versions.
- **People fill the rest:** device description in their words, person in charge, regular use, place; expert name, organisation and method.
- **Hash recheck at download.** Every chosen original is rehashed. A mismatch blocks the pack and alerts the supervisor (tested in `web/src/server/outcome.test.ts`).
- **Outputs:** certificate DOCX and PDF, annexure of hashes and custody, annexure of cited rows as received, storyboard DOCX.
- **Not yet:** administrator-controlled, versioned wording templates (see BUGS.md).
