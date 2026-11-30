// Builds dist/index.json: every coin on Jupiter's live trending / top-traded / organic lists, with a CLIP embedding of its PFP.
// Runs hourly in .github/workflows/index.yml. A coin whose icon did not change keeps its old vector, so only new coins are embedded.
// node scripts/build-index.mjs  (from the repo root, after `npm i` in scripts/)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env, AutoProcessor, CLIPVisionModelWithProjection, RawImage } from "@huggingface/transformers";
import { encodeVec, normalize } from "../src/math.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "dist", "index.json");
const MODEL = "Xenova/clip-vit-base-patch32";
const JUP = "https://lite-api.jup.ag/tokens/v2";
const LISTS = ["toptraded", "toptrending", "toporganicscore"].flatMap((c) => ["5m", "1h", "6h", "24h"].map((i) => `${JUP}/${c}/${i}?limit=100`)).concat([`${JUP}/recent`]);
const MIN_LIQ = 10_000;          // USD liquidity a coin needs to be in the index
const MAX_COINS = 600;
// majors, stables and staked SOL: not memes, and their logos would crowd the answers
const DENY_SYMBOLS = new Set(["SOL", "WSOL", "USDC", "USDT", "USDS", "USD1", "PYUSD", "USDG", "EURC", "JUP", "JTO", "RAY", "BTC", "WBTC", "CBBTC", "ETH", "WETH", "JITOSOL", "MSOL", "BSOL", "JUPSOL", "INF", "HSOL"]);

env.cacheDir = path.join(root, "scripts", ".cache");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url) {
  for (let a = 0; a < 4; a++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": "vector-index/1.0" } });
      if (r.status === 429) { await sleep(2500 * (a + 1)); continue; }
      if (r.ok) return await r.json();
    } catch {}
    await sleep(1000);
  }
  return null;
}

const coins = new Map();
for (const url of LISTS) {
  const list = await getJson(url);
  for (const t of Array.isArray(list) ? list : []) {
    if (!t || !t.id || !t.icon || coins.has(t.id)) continue;
    const sym = String(t.symbol || "").trim();
    if (!sym || DENY_SYMBOLS.has(sym.toUpperCase())) continue;
    if ((t.tags || []).some((x) => /lst|stable/i.test(String(x)))) continue;
    if (!(Number(t.liquidity) >= MIN_LIQ)) continue;
    const vol = t.stats24h ? (Number(t.stats24h.buyVolume) || 0) + (Number(t.stats24h.sellVolume) || 0) : 0;
    coins.set(t.id, { m: t.id, s: sym, n: String(t.name || sym), i: t.icon, mc: Math.round(Number(t.mcap) || 0), liq: Math.round(Number(t.liquidity) || 0), vol: Math.round(vol) });
  }
  await sleep(350);
}
const picked = [...coins.values()].sort((a, b) => b.vol - a.vol).slice(0, MAX_COINS);
console.log(`lists: ${coins.size} coins, keeping ${picked.length}`);

const old = new Map();
if (existsSync(OUT)) { try { for (const c of JSON.parse(readFileSync(OUT, "utf8")).coins || []) old.set(c.m, c); } catch {} }

const processor = await AutoProcessor.from_pretrained(MODEL);
const vision = await CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: "q8" });

let reused = 0, embedded = 0, failed = 0;
const out = [];
for (const c of picked) {
  const prev = old.get(c.m);
  if (prev && prev.i === c.i && prev.v) { out.push({ ...c, v: prev.v }); reused++; continue; }
  try {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 10000);
    const r = await fetch(c.i, { signal: ctl.signal, headers: { "user-agent": "vector-index/1.0" } });
    clearTimeout(tm);
    if (!r.ok) throw new Error("icon " + r.status);
    const img = await RawImage.fromBlob(await r.blob());
    const { image_embeds } = await vision(await processor(img));
    out.push({ ...c, v: encodeVec(normalize(Array.from(image_embeds.data))) });
    embedded++;
  } catch (e) { failed++; }
}
writeFileSync(OUT, JSON.stringify({ updatedAt: new Date().toISOString(), model: MODEL, dtype: "q8", coins: out }));
console.log(`index: ${out.length} coins (${embedded} new, ${reused} kept, ${failed} icons failed) -> ${OUT}`);
if (out.length < 20) { console.error("too few coins, failing the run"); process.exit(1); }
