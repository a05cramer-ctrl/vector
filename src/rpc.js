// Small JSON-RPC client for a public Solana RPC: token bucket, retry with backoff, URL rotation, abort, timeout.
// Settings and their measurements: src/net.js and research/rpc.md.
import {
  RPC_DEFAULT, RPC_RETRIES, RPC_BACKOFF_429_MS, RPC_BACKOFF_NET_MS, RPC_BACKOFF_MAX_MS, RPC_TIMEOUT_MS,
  RPC_BUCKET_CAPACITY, RPC_BUCKET_REFILL_PER_S,
} from "./net.js";

export class NetBlocked extends Error {
  constructor(msg, blockedByPolicy) { super(msg); this.name = "NetBlocked"; this.blockedByPolicy = !!blockedByPolicy; }
}
export class RpcError extends Error {
  constructor(msg, code) { super(msg); this.name = "RpcError"; this.code = code; }
}

// The preview sandbox blocks outside requests with a Content-Security-Policy. The browser reports that
// with an event, which is how the page tells "blocked here" from "the RPC is down".
let policyBlocked = false;
if (typeof document !== "undefined") {
  document.addEventListener("securitypolicyviolation", (e) => {
    if (/connect|default/.test(e.effectiveDirective || e.violatedDirective || "")) policyBlocked = true;
  });
}
export const isPolicyBlocked = () => policyBlocked;
// Opened from a file or inside a sandboxed frame: one failed request is the answer, no retries.
const sandboxed = () => typeof location !== "undefined" && (!/^https?:$/.test(location.protocol) || (typeof window !== "undefined" && window.origin === "null"));

const abortError = (signal) => (signal && signal.reason) || new DOMException("Aborted", "AbortError");
const sleep = (ms, signal) => new Promise((res, rej) => {
  if (signal && signal.aborted) return rej(abortError(signal));
  const t = setTimeout(res, ms);
  if (signal) signal.addEventListener("abort", () => { clearTimeout(t); rej(abortError(signal)); }, { once: true });
});
const rateCode = (c) => c === 429 || c === -32005 || c === -32429;
const busyCode = (c) => c === -32004 || c === -32014 || c === -32016;

// Token bucket shared by every call of one client. Refill is worked out from the clock, so a throttled
// background tab only wakes up late, it does not lose tokens.
export function createBucket(capacity = RPC_BUCKET_CAPACITY, perSecond = RPC_BUCKET_REFILL_PER_S, now = () => Date.now()) {
  let tokens = capacity, last = now();
  const refill = () => { const t = now(); tokens = Math.min(capacity, tokens + ((t - last) / 1000) * perSecond); last = t; };
  return {
    async take(signal) {
      for (;;) {
        refill();
        if (tokens >= 1) { tokens -= 1; return; }
        await sleep(Math.max(20, ((1 - tokens) / perSecond) * 1000), signal);
      }
    },
    empty() { refill(); tokens = 0; },
    level() { refill(); return tokens; },
  };
}

export function createRpc(urls, f = (...a) => fetch(...a), bucket = createBucket()) {
  const list = Array.isArray(urls) && urls.length ? urls.slice() : RPC_DEFAULT.slice();
  let cur = 0, id = 1;

  async function post(body, signal) {
    let netFails = 0;
    for (let attempt = 0; ; attempt++) {
      if (signal && signal.aborted) throw abortError(signal);
      await bucket.take(signal);
      const url = list[cur % list.length];
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), RPC_TIMEOUT_MS);
      const onAbort = () => ctl.abort();
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
      let wait = 0, status = 0;
      try {
        const r = await f(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
        status = r.status;
        let j = null;
        try { j = await r.json(); } catch {}
        const code = j && !Array.isArray(j) && j.error ? j.error.code : 0;
        if (r.status === 429 || rateCode(code)) { bucket.empty(); wait = RPC_BACKOFF_429_MS * 2 ** attempt; }
        else if (r.status >= 500 || busyCode(code)) wait = RPC_BACKOFF_NET_MS * 2 ** attempt;
        else if (r.ok && j) return j;
        // 403 / 400 with a JSON-RPC error: the method or a parameter is not allowed here. Retrying does not help.
        else if (j && j.error) throw new RpcError(j.error.message || "RPC error", j.error.code || r.status);
        else throw new RpcError("RPC answered " + r.status, r.status);
      } catch (e) {
        if (signal && signal.aborted) throw abortError(signal);
        if (e instanceof RpcError) throw e;
        // fetch threw: blocked, offline or timed out
        netFails++;
        await sleep(30, signal);   // lets the browser deliver its policy-violation event first
        if (policyBlocked || sandboxed() || netFails >= 3) throw new NetBlocked("cannot reach the RPC", policyBlocked);
        wait = RPC_BACKOFF_NET_MS * 2 ** (netFails - 1);
      } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
      }
      if (attempt >= RPC_RETRIES) throw status ? new RpcError("RPC busy (" + status + ")", status) : new NetBlocked("cannot reach the RPC", policyBlocked);
      if (list.length > 1) cur++;
      await sleep(Math.min(wait, RPC_BACKOFF_MAX_MS) * (1 + Math.random() * 0.2), signal);
    }
  }

  async function call(method, params = [], opts = {}) {
    const j = await post({ jsonrpc: "2.0", id: id++, method, params }, opts.signal);
    if (j.error) throw new RpcError(j.error.message || "RPC error", j.error.code);
    return j.result;
  }

  // Several calls of the same method. One POST per call unless RPC_TX_BATCH allows more.
  // Returns results in order; an entry the RPC refused is null.
  async function batch(method, paramsList, opts = {}) {
    if (paramsList.length === 1) {
      try { return [await call(method, paramsList[0], opts)]; }
      catch (e) { if (e instanceof RpcError && !(opts.signal && opts.signal.aborted)) return [null]; throw e; }
    }
    const first = id;
    const body = paramsList.map((params) => ({ jsonrpc: "2.0", id: id++, method, params }));
    const j = await post(body, opts.signal);
    const out = new Array(paramsList.length).fill(null);
    for (const item of Array.isArray(j) ? j : []) {
      const i = item.id - first;
      if (i >= 0 && i < out.length && !item.error) out[i] = item.result;
    }
    return out;
  }

  return { call, batch, urls: list, bucket };
}
