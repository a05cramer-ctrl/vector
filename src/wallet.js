// Wallets without an adapter library: Wallet Standard first, the classic injected providers as a fallback.
import { b58encode } from "./util/base58.js";

const CHAIN = "solana:mainnet";
const found = new Map(); // name -> wallet
const listeners = new Set();
let started = false;

function addStandard(w) {
  try {
    if (!w || !w.features || !w.features["standard:connect"]) return;
    if (!(w.chains || []).some((c) => String(c).startsWith("solana:"))) return;
    found.set(w.name, { name: w.name, icon: typeof w.icon === "string" && w.icon.startsWith("data:image/") ? w.icon : "", kind: "standard", raw: w });
    listeners.forEach((f) => f());
  } catch {}
}

function addInjected() {
  const cands = [
    ["Phantom", () => window.phantom && window.phantom.solana, "isPhantom"],
    ["Solflare", () => window.solflare, "isSolflare"],
    ["Backpack", () => window.backpack, "isBackpack"],
  ];
  for (const [name, get, flag] of cands) {
    try {
      const p = get();
      if (p && p[flag] && typeof p.connect === "function" && !found.has(name)) found.set(name, { name, icon: "", kind: "injected", raw: p });
    } catch {}
  }
}

export function startWalletDiscovery(onChange) {
  if (onChange) listeners.add(onChange);
  if (started || typeof window === "undefined") return;
  started = true;
  const api = Object.freeze({ register: (...ws) => { ws.forEach(addStandard); return () => {}; } });
  try {
    window.addEventListener("wallet-standard:register-wallet", (e) => { try { e.detail(api); } catch {} });
    window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api }));
  } catch {}
  addInjected();
  // providers that inject a little late
  setTimeout(() => { addInjected(); listeners.forEach((f) => f()); }, 800);
}

export function wallets() {
  const order = ["Phantom", "Solflare", "Backpack"];
  return [...found.values()].sort((a, b) => {
    const ia = order.indexOf(a.name), ib = order.indexOf(b.name);
    return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib) || a.name.localeCompare(b.name);
  });
}

// -> { address, wallet }
export async function connect(w) {
  if (w.kind === "standard") {
    const res = await w.raw.features["standard:connect"].connect();
    const acc = (res && res.accounts && res.accounts[0]) || (w.raw.accounts && w.raw.accounts[0]);
    if (!acc) throw new Error("The wallet returned no account.");
    w.account = acc;
    return { address: acc.address, wallet: w };
  }
  const res = await w.raw.connect();
  const pk = (res && res.publicKey) || w.raw.publicKey;
  if (!pk) throw new Error("The wallet returned no account.");
  return { address: pk.toString(), wallet: w };
}

export function canSign(w) {
  return !!(w && w.kind === "standard" && w.account && (w.raw.features["solana:signAndSendTransaction"] || w.raw.features["solana:signTransaction"]));
}

// Signs a serialized transaction and sends it. Returns the base58 signature.
// `sendRaw(bytes)` is used when the wallet can only sign (it then goes out through the page's RPC).
export async function signAndSend(w, txBytes, sendRaw) {
  if (!canSign(w)) throw new Error("This wallet cannot sign here. Open the page in Phantom, Solflare or Backpack.");
  const f = w.raw.features;
  if (f["solana:signAndSendTransaction"]) {
    const out = await f["solana:signAndSendTransaction"].signAndSendTransaction({ account: w.account, chain: CHAIN, transaction: txBytes });
    const sig = out && out[0] && out[0].signature;
    if (!sig) throw new Error("The wallet returned no signature.");
    return typeof sig === "string" ? sig : b58encode(sig);
  }
  const out = await f["solana:signTransaction"].signTransaction({ account: w.account, chain: CHAIN, transaction: txBytes });
  const signed = out && out[0] && out[0].signedTransaction;
  if (!signed) throw new Error("The wallet returned no signed transaction.");
  return sendRaw(signed);
}
