// Build mode. ANIK_TRAINING_MODE=1 at build time turns on the training aids: the training password and code on the
// sign-in pages and the synthetic work of the demo case. Off by default; production builds are built without it.
// __ANIK_TRAINING__ is a literal from vite.config.ts, so code behind `if (__ANIK_TRAINING__)` is removed from a
// production build. Guard every training-only import with it directly.
export const TRAINING: boolean = __ANIK_TRAINING__;
