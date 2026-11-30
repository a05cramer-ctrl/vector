import { parse, findCoin, combine, nearest, decodeVec, format } from "./math.js";
import { loadText, loadImage } from "./clip.js";
import { startWalletDiscovery, wallets, connect, canSign, signAndSend } from "./wallet.js";
import { buildSwap, assemble, quoteFromBuild, RateLimited } from "./swap/jupiter.js";
import { getRpc } from "./rpcClient.js";
import { bytesToB64 } from "./util/tx.js";
import { short } from "./util/format.js";
import {
  INDEX_URL, WORD_WEIGHT, HOLD_UNLOCK, BUY_DEFAULT_SOL, BUY_SLIPPAGE_BPS, BUY_UNITS, WSOL_MINT, LAMPORTS_PER_SOL,
  CONFIRM_TRIES, CONFIRM_POLL_MS, SOLSCAN_TX, X_INTENT, RPC_COMMITMENT,
} from "./net.js";

const cfg = window.VECTOR_CFG || {};
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 1800); }
const money = (n) => !(n > 0) ? "—" : n >= 1e9 ? "$" + (n / 1e9).toFixed(2) + "B" : n >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Math.round(n);

// ---- links
if (cfg.CA) { $("caChip").hidden = false; $("caShort").textContent = short(cfg.CA, 4, 4); $("caChip").onclick = () => navigator.clipboard.writeText(cfg.CA).then(() => toast("CA copied")); }
for (const [id, url] of [["navX", cfg.X], ["footX", cfg.X], ["navBuy", cfg.BUY], ["footBuy", cfg.BUY]]) if (url) { $(id).href = url; $(id).hidden = false; }

// ---- the index
let index = [], indexAt = null;
const EXAMPLES = [
  "$PEPE − frog + dog", "$DOGE − dog + cat", "$PEPE − frog + duck", "$WIF − dog + cat", "$BONK − dog + frog", "$POPCAT − cat + dog",
  "$MEW − cat + frog", "$PNUT − squirrel + dog", "$MOODENG − hippo + cat", "$FARTCOIN − fart + money", "$PEPE + sunglasses", "$DOGE + crown",
];
async function loadIndex() {
  const r = await fetch(INDEX_URL + "?t=" + Math.floor(Date.now() / 300000), { cache: "no-cache" });
  if (!r.ok) throw new Error("index " + r.status);
  const j = await r.json();
  index = (j.coins || []).map((c) => ({ ...c, vec: decodeVec(c.v) }));
  indexAt = j.updatedAt ? new Date(j.updatedAt) : null;
  const mins = indexAt ? Math.max(0, Math.round((Date.now() - indexAt) / 60000)) : null;
  $("idxLine").textContent = `Right now: ${index.length} coins, updated ${mins === null ? "" : mins < 1 ? "just now" : mins + " min ago"}.`;
  const ok = EXAMPLES.filter((e) => parse(e).every((t) => t.kind !== "coin" || findCoin(index, t.key))).slice(0, 5);
  $("examples").innerHTML = '<span class="k">Try</span>' + ok.map((e) => `<button type="button" class="ex">${esc(e)}</button>`).join("");
  $("examples").querySelectorAll(".ex").forEach((b) => (b.onclick = () => { $("expr").value = b.textContent; renderChips(); solve(); }));
  if (!$("expr").value && ok[0]) { $("expr").value = ok[0]; renderChips(); }
}

// ---- expression chips
let pic = null; // { vec, url } once a holder dropped a picture
const isPicWord = (t) => t.kind === "word" && pic && (t.text === "you" || t.text === "me" || t.text === "my picture");
function renderChips() {
  const terms = parse($("expr").value);
  $("chips").innerHTML = terms.map((t, i) => {
    const op = i === 0 && t.sign > 0 ? "" : `<span class="op">${t.sign < 0 ? "−" : "+"}</span>`;
    if (isPicWord(t)) return op + `<span class="chip coin"><img src="${pic.url}" alt="">you</span>`;
    if (t.kind === "coin") {
      const c = index.length ? findCoin(index, t.key) : null;
      if (c) return op + `<span class="chip coin"><img src="${esc(c.i)}" alt="" loading="lazy" referrerpolicy="no-referrer">$${esc(c.s)}</span>`;
      return op + `<span class="chip miss" title="Not on the live lists right now">$${esc(t.key)}</span>`;
    }
    return op + `<span class="chip word">${esc(t.text)}</span>`;
  }).join("");
}
$("expr").addEventListener("input", renderChips);

// ---- solve
let modelReady = false;
const status = (msg) => { $("status").textContent = msg || ""; };
function progress(p) {
  if (modelReady || !p || p.status !== "progress" || !p.total) return;
  status(`Loading CLIP into your browser: ${Math.round((p.loaded / p.total) * 100)}% (about 65 MB, the first time only)`);
}
let solving = 0;
async function solve() {
  const terms = parse($("expr").value);
  if (!terms.length) return status("Type something like $PEPE − frog + dog.");
  if (!index.length) return status("The coin index has not loaded. Refresh in a moment.");
  for (const t of terms) {
    if (isPicWord(t)) { t.kind = "coin"; t.vec = pic.vec; t.self = true; continue; }
    if (t.kind === "coin") {
      const c = findCoin(index, t.key);
      if (!c) return status(`$${t.key} is not on Jupiter's live lists right now. Try a coin with volume today.`);
      t.coin = c; t.vec = c.vec;
    }
  }
  const id = ++solving;
  $("eqBtn").disabled = true;
  try {
    const words = terms.filter((t) => t.kind === "word").map((t) => t.text);
    if (words.length) {
      if (!modelReady) status("Loading CLIP into your browser (about 65 MB, the first time only)…");
      const embed = await loadText(progress);
      modelReady = true;
      const vs = await embed(words);
      terms.filter((t) => t.kind === "word").forEach((t, i) => (t.vec = vs[i]));
    }
    if (id !== solving) return;
    const v = combine(terms, WORD_WEIGHT);
    const exclude = terms.filter((t) => t.coin).map((t) => t.coin.m);
    const top = nearest(index, v, exclude, 3);
    status("");
    showAnswer(terms, top);
  } catch (e) {
    status("CLIP did not load: " + (e && e.message ? e.message : e) + ". Check your connection and press = again.");
  } finally { $("eqBtn").disabled = false; }
}
$("exprForm").addEventListener("submit", (e) => { e.preventDefault(); solve(); });

let current = null;
function showAnswer(terms, top) {
  if (!top.length) return status("Nothing close enough. Try other words.");
  const [b, ...rest] = top;
  const c = b.coin;
  current = { terms, coin: c };
  const shown = format(terms.map((t) => (t.self ? { ...t, kind: "word", text: "you" } : t)), index);
  $("answer").hidden = false;
  $("best").innerHTML = `
    <div class="eqline mono">${esc(shown)} =</div>
    <div class="res">
      <img class="pfp" src="${esc(c.i)}" alt="" referrerpolicy="no-referrer">
      <div class="meta">
        <b class="sym">$${esc(c.s)}</b>
        <span class="nm">${esc(c.n)}</span>
        <span class="nums mono">mcap ${money(c.mc)} · liq ${money(c.liq)} · closeness ${(b.score * 100).toFixed(1)}</span>
        <span class="mint mono" title="${esc(c.m)}">${esc(short(c.m, 6, 6))}</span>
      </div>
    </div>
    <div class="buy">
      <label class="amt"><input id="amt" inputmode="decimal" value="${BUY_DEFAULT_SOL}"><span>SOL</span></label>
      <button class="go" id="buyBtn" type="button">Buy $${esc(c.s)}</button>
      <button class="ghost" id="postBtn" type="button">Post it</button>
      <a class="ghost" href="https://gmgn.ai/sol/token/${esc(c.m)}" target="_blank" rel="noopener">Chart</a>
    </div>
    <div class="walletpick" id="buyWallets" hidden></div>
    <p class="buymsg mono" id="buyMsg"></p>`;
  $("runners").innerHTML = rest.map((r) => `<button type="button" class="runner" data-m="${esc(r.coin.m)}"><img src="${esc(r.coin.i)}" alt="" referrerpolicy="no-referrer"><b>$${esc(r.coin.s)}</b><span class="mono">${(r.score * 100).toFixed(1)}</span></button>`).join("");
  $("runners").querySelectorAll(".runner").forEach((el) => (el.onclick = () => {
    const pick = top.find((r) => r.coin.m === el.dataset.m);
    showAnswer(terms, [pick, ...top.filter((r) => r !== pick)]);
  }));
  $("buyBtn").onclick = () => buy(c);
  $("postBtn").onclick = () => {
    const site = cfg.SITE || location.origin;
    const text = `${shown} = $${c.s}\n\n${site}`;
    window.open(X_INTENT + "?text=" + encodeURIComponent(text), "_blank", "noopener");
  };
}

// ---- wallets + buy
let session = null;
startWalletDiscovery(() => { renderWalletList($("wallets"), afterGateConnect); });
function renderWalletList(el, then) {
  const ws = wallets();
  el.innerHTML = ws.length ? ws.map((w, i) => `<button type="button" class="wbtn" data-i="${i}">${w.icon ? `<img src="${w.icon}" alt="">` : ""}${esc(w.name)}</button>`).join("")
    : '<a class="wbtn" href="https://phantom.com/download" target="_blank" rel="noopener">Install a Solana wallet</a>';
  el.querySelectorAll("button.wbtn").forEach((b) => (b.onclick = async () => {
    try { session = await connect(ws[Number(b.dataset.i)]); then && then(); } catch (e) { toast(e.message || "Wallet refused"); }
  }));
}
async function buy(c) {
  const msg = (t) => ($("buyMsg").textContent = t);
  if (!session) { const el = $("buyWallets"); el.hidden = false; renderWalletList(el, () => { el.hidden = true; buy(c); }); return; }
  if (!canSign(session.wallet)) return msg("This wallet cannot sign here. Use Phantom, Solflare or Backpack.");
  const sol = Number(String($("amt").value).replace(",", "."));
  if (!(sol > 0)) return msg("Enter an amount of SOL.");
  const btn = $("buyBtn"); btn.disabled = true;
  try {
    msg("Getting a route from Jupiter…");
    const b = await buildSwap({ inputMint: WSOL_MINT, outputMint: c.m, amount: Math.round(sol * LAMPORTS_PER_SOL), taker: session.address, slippageBps: BUY_SLIPPAGE_BPS, platformFeeBps: 0 });
    const tx = assemble(b, session.address, BUY_UNITS);
    const q = quoteFromBuild(b);
    msg("Sign in your wallet…");
    const sig = await signAndSend(session.wallet, tx, (bytes) => getRpc().call("sendTransaction", [bytesToB64(bytes), { encoding: "base64", skipPreflight: true, maxRetries: 3 }]));
    msg("Sent. Waiting for Solana…");
    const out = await waitFor(sig, q.lastValidBlockHeight);
    if (out.landed && !out.err) $("buyMsg").innerHTML = `Bought $${esc(c.s)}. <a href="${SOLSCAN_TX}${sig}" target="_blank" rel="noopener">View on Solscan</a>`;
    else if (out.err) $("buyMsg").innerHTML = `The swap failed on chain (price moved past slippage). No coins bought. <a href="${SOLSCAN_TX}${sig}" target="_blank" rel="noopener">Solscan</a>`;
    else msg("Not confirmed yet. Check your wallet in a minute.");
  } catch (e) {
    msg(e instanceof RateLimited ? "Jupiter is busy. Try again in a few seconds." : (e && e.message) || "The swap did not go through.");
  } finally { btn.disabled = false; }
}
async function waitFor(sig, lastValid) {
  const rpc = getRpc();
  for (let i = 0; i < CONFIRM_TRIES; i++) {
    const r = await rpc.call("getSignatureStatuses", [[sig], { searchTransactionHistory: false }]);
    const st = r && r.value && r.value[0];
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized" || st.err)) return { landed: true, err: st.err || null };
    if (lastValid && i % 4 === 3) { const h = await rpc.call("getBlockHeight", [{ commitment: RPC_COMMITMENT }]); if (h > lastValid) return { landed: false, err: "expired" }; }
    await new Promise((res) => setTimeout(res, CONFIRM_POLL_MS));
  }
  return { landed: false, err: null };
}

// ---- holders: your own picture
async function holdings(owner) {
  if (!cfg.CA) return 0;
  const r = await getRpc().call("getTokenAccountsByOwner", [owner, { mint: cfg.CA }, { encoding: "jsonParsed", commitment: RPC_COMMITMENT }]);
  let n = 0;
  for (const a of (r && r.value) || []) { const ui = a.account.data.parsed.info.tokenAmount.uiAmount; n += Number(ui) || 0; }
  return n;
}
async function afterGateConnect() {
  $("gateMsg").textContent = "Checking " + short(session.address, 4, 4) + "…";
  try {
    const n = await holdings(session.address);
    if (n >= HOLD_UNLOCK) { $("gate").hidden = true; $("drop").hidden = false; return; }
    $("gateMsg").textContent = `${short(session.address, 4, 4)} holds ${Math.floor(n).toLocaleString("en-US")} $VECTOR. Your picture unlocks at 1,000,000.`;
  } catch { $("gateMsg").textContent = "Could not read the wallet from Solana. Try again."; }
}
async function takePicture(file) {
  if (!file || !/^image\//.test(file.type)) return;
  const url = URL.createObjectURL(file);
  $("dropImg").src = url; $("dropImg").hidden = false; $("dropMsg").textContent = "Reading your picture…";
  try {
    const embedImage = await loadImage(progress);
    pic = { vec: await embedImage(file), url };
    $("dropMsg").textContent = "Done. It's \"you\" in the box above.";
    $("expr").value = "you − human + frog"; renderChips();
    document.getElementById("calc").scrollIntoView({ behavior: "smooth", block: "center" });
    solve();
  } catch (e) { $("dropMsg").textContent = "Could not read that picture: " + (e.message || e); }
}
$("file").addEventListener("change", (e) => takePicture(e.target.files[0]));
$("drop").addEventListener("dragover", (e) => { e.preventDefault(); $("drop").classList.add("over"); });
$("drop").addEventListener("dragleave", () => $("drop").classList.remove("over"));
$("drop").addEventListener("drop", (e) => { e.preventDefault(); $("drop").classList.remove("over"); takePicture(e.dataTransfer.files[0]); });

// ---- the field: tiny arrows that turn toward the pointer
(function field() {
  const cv = $("field"), cx = cv.getContext("2d");
  let w = 0, h = 0, mx = -1, my = -1, raf = 0, dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = () => { const r = cv.getBoundingClientRect(); w = r.width; h = r.height; cv.width = w * dpr; cv.height = h * dpr; draw(); };
  function draw() {
    raf = 0; cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h);
    const gap = 46, L = 9;
    for (let y = gap / 2; y < h; y += gap) for (let x = gap / 2; x < w; x += gap) {
      const a = mx < 0 ? -0.6 : Math.atan2(my - y, mx - x);
      const d = mx < 0 ? 1e9 : Math.hypot(mx - x, my - y);
      const k = Math.max(0, 1 - d / 420);
      cx.strokeStyle = k > 0 ? `rgba(61,123,255,${0.12 + 0.55 * k})` : "rgba(255,255,255,.07)";
      cx.lineWidth = 1.4;
      const dx = Math.cos(a) * L, dy = Math.sin(a) * L;
      cx.beginPath(); cx.moveTo(x - dx, y - dy); cx.lineTo(x + dx, y + dy);
      cx.lineTo(x + dx - Math.cos(a - 0.6) * 4, y + dy - Math.sin(a - 0.6) * 4);
      cx.moveTo(x + dx, y + dy); cx.lineTo(x + dx - Math.cos(a + 0.6) * 4, y + dy - Math.sin(a + 0.6) * 4);
      cx.stroke();
    }
  }
  addEventListener("resize", size);
  cv.parentElement.addEventListener("pointermove", (e) => { const r = cv.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; if (!raf) raf = requestAnimationFrame(draw); });
  cv.parentElement.addEventListener("pointerleave", () => { mx = my = -1; if (!raf) raf = requestAnimationFrame(draw); });
  size();
})();

// ---- start
loadIndex().catch(() => status("The coin index did not load. Refresh in a moment."));
// warm the text model in the background so the first = is fast
setTimeout(() => loadText(progress).then(() => (modelReady = true)).catch(() => {}), 1200);

const io = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.remove("pre"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" }) : null;
document.querySelectorAll(".rv-s").forEach((el) => { if (io && el.getBoundingClientRect().top > innerHeight) { el.classList.add("pre"); io.observe(el); } });
