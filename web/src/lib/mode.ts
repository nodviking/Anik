// Build mode. ANIK_TRAINING_MODE=1 at build time turns on the training aids (offline sign-in, the training password
// and code on the sign-in pages, the in-page training data). Off by default; production builds are built without it.
export const TRAINING: boolean = import.meta.env.ANIK_TRAINING_MODE === '1';
