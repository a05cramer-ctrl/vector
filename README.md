# VECTOR

Do math with coins: `$PEPE − frog + dog` lands on a real live Solana coin.

- Every coin on Jupiter's live trending / top-traded / organic lists has its PFP turned into a CLIP vector (`scripts/build-index.mjs`, hourly via `.github/workflows/index.yml`) → `dist/index.json`.
- The page embeds your words with CLIP's text half in the browser (transformers.js), adds and subtracts, and returns the nearest live coin. One tap buys it through Jupiter.
- `npm test` covers parsing, lookups, the arithmetic and the vector encoding.
