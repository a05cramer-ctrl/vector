// Jupiter: token lookup, swap build (quote + instructions in one answer), SOL price.
// Endpoints and limits live in src/net.js; what works keyless is written up in research/jupiter.md.
import { JUP_BUILD, JUP_BUILD_MAX_BYTES, JUP_TOKEN_SEARCH, JUP_PRICE, WSOL_MINT } from "../net.js";
import { NetBlocked, isPolicyBlocked } from "../rpc.js";
import { compileV0, unsignedTx, computeUnitLimitIx } from "../util/tx.js";
import { b64ToBytes } from "../util/base58.js";

export class RateLimited extends Error { constructor() { super("Jupiter is rate limiting"); this.name = "RateLimited"; } }

async function get(url, init) {
  let r;
  try { r = await fetch(url, init); }
  catch (e) {
    if (e && e.name === "AbortError") throw e;
    await new Promise((res) => setTimeout(res, 30));
    throw new NetBlocked("cannot reach Jupiter", isPolicyBlocked());
  }
  let body = null;
  try { body = await r.json(); } catch {}
  if (r.status === 429) throw new RateLimited();
  if (!r.ok) {
    const msg = (body && (body.error || body.message || body.errorCode)) || "Jupiter answered " + r.status;
    const err = new Error(String(msg)); err.status = r.status; err.code = body && (body.errorCode || body.code);
    throw err;
  }
  return body;
}

// -> { id, name, symbol, decimals, icon, tokenProgram } or null when Jupiter does not know the mint
export async function findToken(mint, signal) {
  const list = await get(JUP_TOKEN_SEARCH + "?query=" + encodeURIComponent(mint), { signal });
  const arr = Array.isArray(list) ? list : [];
  const t = arr.find((x) => x && x.id === mint);
  if (!t) return null;
  const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : null);
  return {
    id: mint, name: String(t.name || ""), symbol: String(t.symbol || ""), decimals: Number(t.decimals), icon: typeof t.icon === "string" ? t.icon : "",
    tokenProgram: String(t.tokenProgram || ""), dev: typeof t.dev === "string" ? t.dev : "",
    usdPrice: num(t.usdPrice), mcap: num(t.mcap), liquidity: num(t.liquidity), totalSupply: num(t.totalSupply), circSupply: num(t.circSupply),
    launchpad: typeof t.launchpad === "string" ? t.launchpad : "",
  };
}

// One call gives the route, the amounts and the instructions. `platformFeeBps` 0 = no fee and no fee account.
export function buildSwap({ inputMint, outputMint, amount, taker, slippageBps, platformFeeBps, feeAccount, maxBytes }, signal) {
  const q = new URLSearchParams({ inputMint, outputMint, amount: String(amount), taker, slippageBps: String(slippageBps), maxBytes: String(maxBytes || JUP_BUILD_MAX_BYTES) });
  if (platformFeeBps > 0 && feeAccount) { q.set("platformFeeBps", String(platformFeeBps)); q.set("feeAccount", feeAccount); }
  return get(JUP_BUILD + "?" + q, { signal });
}

// The numbers the swap box shows, taken from a build answer.
export function quoteFromBuild(b) {
  return {
    inAmount: String(b.inAmount), outAmount: String(b.outAmount), otherAmountThreshold: String(b.otherAmountThreshold || b.outAmount),
    priceImpactPct: b.priceImpactPct, routePlan: Array.isArray(b.routePlan) ? b.routePlan : [],
    lastValidBlockHeight: b.blockhashWithMetadata && b.blockhashWithMetadata.lastValidBlockHeight,
  };
}

// Instructions of a build answer in order, with the index of the swap instruction. `guards` go right before the swap.
export function instructionList(b, units, guards = []) {
  const conv = (ix) => ({ programId: ix.programId, accounts: ix.accounts || [], data: b64ToBytes(ix.data || "") });
  const list = [computeUnitLimitIx(units)];
  for (const ix of b.computeBudgetInstructions || []) list.push(conv(ix));
  for (const ix of b.setupInstructions || []) list.push(conv(ix));
  if (!b.swapInstruction) throw new Error("Jupiter returned no swap instruction.");
  const guardIxIndexes = [];
  for (const g of guards) { guardIxIndexes.push(list.length); list.push(g); }
  const swapIndex = list.length;
  list.push(conv(b.swapInstruction));
  if (b.cleanupInstruction) list.push(conv(b.cleanupInstruction));
  for (const ix of b.otherInstructions || []) list.push(conv(ix));
  return { list, guardIxIndexes, swapIndex };
}

export function blockhashOf(b) {
  const bh = b.blockhashWithMetadata && b.blockhashWithMetadata.blockhash;
  if (!bh) throw new Error("Jupiter returned no blockhash.");
  return typeof bh === "string" ? bh : Uint8Array.from(bh);
}

// Unsigned v0 transaction from a build answer: compute-unit limit, Jupiter's compute price, setup, swap, cleanup, other.
export function assemble(b, taker, units) {
  const conv = (ix) => ({ programId: ix.programId, accounts: ix.accounts || [], data: b64ToBytes(ix.data || "") });
  const list = [computeUnitLimitIx(units)];
  for (const ix of b.computeBudgetInstructions || []) list.push(conv(ix));
  for (const ix of b.setupInstructions || []) list.push(conv(ix));
  if (!b.swapInstruction) throw new Error("Jupiter returned no swap instruction.");
  list.push(conv(b.swapInstruction));
  if (b.cleanupInstruction) list.push(conv(b.cleanupInstruction));
  for (const ix of b.otherInstructions || []) list.push(conv(ix));
  const bh = b.blockhashWithMetadata && b.blockhashWithMetadata.blockhash;
  if (!bh) throw new Error("Jupiter returned no blockhash.");
  const blockhash = typeof bh === "string" ? bh : Uint8Array.from(bh);
  return unsignedTx(compileV0({ payer: taker, instructions: list, blockhash, lookupTables: b.addressesByLookupTableAddress || {} }));
}

// SOL price in USD, or null.
export async function solPrice(signal) {
  const j = await get(JUP_PRICE + "?ids=" + WSOL_MINT, { signal });
  const e = j && j[WSOL_MINT];
  const p = e && Number(e.usdPrice);
  return p > 0 ? p : null;
}

// What PAR and a 1% terminal take on this quote, in lamports. The SOL side is always the fee side.
export function compare(quote, { solIsInput, feeBps, terminalBps }) {
  const inAmt = Number(quote.inAmount), outAmt = Number(quote.outAmount);
  // buy: the trade size is the SOL going in. sell: the SOL coming out before the PAR fee was taken.
  const size = solIsInput ? inAmt : feeBps > 0 ? outAmt / (1 - feeBps / 10000) : outAmt;
  return { size: Math.round(size), par: Math.round((size * feeBps) / 10000), terminal: Math.round((size * terminalBps) / 10000) };
}
