// Every endpoint and every tuning number the page uses lives here.
// Change a value here and rebuild; nothing else in src/ hard-codes a host or a limit.

// ---- Solana RPC -----------------------------------------------------------
// Measured from a browser on 2026-11-27 (research/rpc.md). publicnode is the one keyless RPC that answers
// with CORS today. config.js (window.VECTOR_CFG.RPC) overrides this list at run time.
export const RPC_DEFAULT = ["https://solana-rpc.publicnode.com"];
// getTransaction calls per JSON-RPC POST. publicnode refuses batch arrays ("maximum ... in a batch request is 1"), so 1.
export const RPC_TX_BATCH = 1;
// POSTs in flight at once while reading transactions. 10 ran without a single 429; 20 and 50 did not.
export const RPC_TX_CONCURRENCY = 10;
// Client-side token bucket: publicnode allows a burst of about 550-620 requests, then about 10 a second.
// Every RPC call of any method takes one token.
export const RPC_BUCKET_CAPACITY = 500;
export const RPC_BUCKET_REFILL_PER_S = 9;
// getSignaturesForAddress page size (RPC maximum is 1000).
export const RPC_SIG_PAGE = 1000;
// Retries per request on 429 / 5xx / network error before the request is given up.
export const RPC_RETRIES = 7;
// On 429 the bucket is emptied and the request waits RPC_BACKOFF_429_MS x 2^attempt, capped at RPC_BACKOFF_MAX_MS.
export const RPC_BACKOFF_429_MS = 1000;
// On a network error or 5xx: RPC_BACKOFF_NET_MS x 2^attempt, same cap.
export const RPC_BACKOFF_NET_MS = 500;
export const RPC_BACKOFF_MAX_MS = 8000;
// Per-request timeout (ms).
export const RPC_TIMEOUT_MS = 20000;
// Commitment used for every read.
export const RPC_COMMITMENT = "confirmed";
// Version 1 transactions exist: with 0 here about 27% of current pump.fun transactions fail to load (-32015).
export const RPC_MAX_TX_VERSION = 1;
// publicnode answers getMultipleAccounts for at most this many accounts.
export const RPC_MULTI_MAX = 10;

// ---- Receipt scan ---------------------------------------------------------
// Free scan depth lives in config.js (FREE_SCAN_TX). The holder scan reads this many days back...
export const FULL_SCAN_DAYS = 365;
// ...but never more than this many transactions (at 9 a second, 25,000 is about 45 minutes).
export const FULL_SCAN_MAX_TX = 25000;
// The receipt re-renders at most once per this many ms while a scan runs.
export const SCAN_RENDER_MS = 120;

// ---- Jupiter (research/jupiter.md, keyless from a browser, 2026-11-27) ------
// Quote and swap in one call: route, amounts and the instructions for a v0 transaction, with platformFeeBps + feeAccount.
// Keyless limit: 5 calls per 10 s per visitor.
// The only keyless route that takes a WSOL-side fee on Token-2022 pump.fun coins (v1 /swap fails there).
export const JUP_BUILD = "https://api.jup.ag/swap/v2/build";
// Keeps the built route small enough for one transaction (limit 1232 bytes) with room for the compute-limit instruction.
export const JUP_BUILD_MAX_BYTES = 1100;   // no guards; guarded buys use guardMaxBytes(n) below
// Token search by mint (name, symbol, decimals, icon, tokenProgram). 5 calls per 10 s keyless.
export const JUP_TOKEN_SEARCH = "https://api.jup.ag/tokens/v2/search";
// SOL/USD price. Response: { [mint]: { usdPrice } }.
export const JUP_PRICE = "https://api.jup.ag/price/v3";
// Debounce after typing stops (ms, >= 600) and the slow refresh while an amount is in the box (ms, >= 10000).
// Together they keep one visitor under Jupiter's 5 calls per 10 s.
export const QUOTE_DEBOUNCE_MS = 700;
export const QUOTE_REFRESH_MS = 15000;
// After a 429 from Jupiter the quote is tried again after this long (ms).
export const QUOTE_RETRY_429_MS = 4000;
// Smallest gap between two build calls from this page (ms).
export const JUP_MIN_GAP_MS = 2100;
// Default slippage and the presets shown in the swap box (basis points).
export const SLIPPAGE_DEFAULT_BPS = 100;
export const SLIPPAGE_PRESETS_BPS = [50, 100, 300];
// The comparison line under the quote uses this terminal fee (basis points). SPEC: "a 1% terminal".
export const TERMINAL_BPS = 100;
// Compute units: simulate with SWAP_SIM_UNITS, then ask for used x SWAP_UNITS_MARGIN. SWAP_UNITS_FALLBACK if the simulation gives no number.
export const SWAP_SIM_UNITS = 1_400_000;
export const SWAP_UNITS_MARGIN = 1.2;
export const SWAP_UNITS_FALLBACK = 400_000;

// ---- Chain constants ------------------------------------------------------
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const SYSTEM_PROGRAM = "11111111111111111111111111111111";
export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
export const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export const COMPUTE_BUDGET_PROGRAM = "ComputeBudget111111111111111111111111111111";
export const LAMPORTS_PER_SOL = 1_000_000_000;
// Network base fee per signature (lamports). Anything above it in meta.fee is priority fee.
export const BASE_FEE_LAMPORTS = 5000;
// Memo the burn job writes on every burn transaction; the live strip looks for it.
export const BURN_MEMO = "revert:burn:v1";

// ---- Live strip -----------------------------------------------------------
// Pages of 1000 signatures read to count swaps through the fee account. Past this the count shows with a "+".
export const STATS_MAX_SIG_PAGES = 10;
// At most this many burn transactions are opened to sum the $PAR burned.
export const STATS_MAX_BURN_TX = 60;

// ---- Links ----------------------------------------------------------------
export const SOLSCAN_TX = "https://solscan.io/tx/";
export const SOLSCAN_ACCOUNT = "https://solscan.io/account/";
export const X_INTENT = "https://x.com/intent/post";
export const X_PROFILE = "https://x.com/";
export const PUMP_COIN = "https://pump.fun/coin/";
// Where "Install a Solana wallet" sends a visitor without one.
export const WALLET_INSTALL_URL = "https://phantom.com/download";

// ---- REVERT guards (SPEC.md, verified by mainnet simulation 2026-11-28) -----
// Lighthouse: public assertion program. AssertTokenAccount "amount >= value" fails the whole transaction.
export const LIGHTHOUSE_PROGRAM = "L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95";
export const LH_ERR_FAILED = 6001;    // the check did not hold: the wallet holds less
export const LH_ERR_MISSING = 6009;   // the token account does not exist any more: the wallet closed it
// Every guarded buy carries this read-only account, so its history lists every REVERT buy.
export const MARKER_DEFAULT = "G4qnR6u5eR9rTE1wNoUPFrTP2EH4nrqBuAot7CAau4D3";
// Wallets one buy can watch.
export const MAX_WATCH = 4;
// Tolerance choices (% a watched wallet may drop before the buy cancels). 0 = any sell cancels.
export const TOLERANCE_CHOICES = [0, 5, 25];
// Size budget: a v0 transaction is at most 1232 bytes.
export const TX_MAX_BYTES = 1232;
// Jupiter maxBytes for a guarded buy: room for Lighthouse id + marker (64), 48 per guard, 24 spare.
export const guardMaxBytes = (n) => TX_MAX_BYTES - 64 - 48 * n - 24;
// Extra compute units per guard on top of the simulated number.
export const GUARD_UNITS = 3500;
// Signatures of the marker read for the live strip.
export const STATS_LIMIT = 50;
// Server endpoint for the largest holders (needs the Helius key on the server).
export const HOLDERS_API = "/api/holders";
// Polling for the outcome after sending (ms, tries).
export const CONFIRM_POLL_MS = 1500;
export const CONFIRM_TRIES = 40;
export const GMGN_TOKEN = "https://gmgn.ai/sol/token/";

// ---- VECTOR -----------------------------------------------------------------
// CLIP ViT-B/32 (quantized). The page embeds words with its text half; scripts/build-index.mjs embeds every coin's PFP with its image half.
export const CLIP_MODEL = "Xenova/clip-vit-base-patch32";
export const CLIP_DTYPE = "q8";
export const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.0";
// Words are embedded as this sentence, the way CLIP was trained.
export const TEXT_TEMPLATE = (w) => "a picture of " + w;
// Word terms are scaled by this when coins are in the sum, so "− frog + dog" can move a PFP (measured: 1.5 gave PEPE−frog+dog = WIF).
export const WORD_WEIGHT = 1.5;
// The coin index the hourly GitHub Action writes.
export const INDEX_URL = "index.json";
// Holding this many $VECTOR unlocks math on your own picture.
export const HOLD_UNLOCK = 1_000_000;
export const BUY_DEFAULT_SOL = 0.1;
export const BUY_SLIPPAGE_BPS = 300;
export const BUY_UNITS = 400_000;
