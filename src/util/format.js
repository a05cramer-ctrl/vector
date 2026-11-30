import { LAMPORTS_PER_SOL } from "../net.js";

// Lamports (number or bigint) -> "1.234567" with a fixed number of decimals, no float rounding surprises.
export function sol(lamports, dp = 6) {
  let n = BigInt(Math.round(Number(lamports)));
  const neg = n < 0n; if (neg) n = -n;
  const scale = 10n ** BigInt(9 - dp);
  n = (n + scale / 2n) / scale;
  const s = n.toString().padStart(dp + 1, "0");
  const int = s.slice(0, s.length - dp).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + int + (dp ? "." + s.slice(-dp) : "");
}

export function usd(lamports, price) {
  if (!(price > 0)) return null;
  const v = (Number(lamports) / LAMPORTS_PER_SOL) * price;
  return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function int(n) { return Number(n).toLocaleString("en-US"); }

export function short(addr, a = 4, b = 4) {
  if (!addr) return "";
  return addr.length <= a + b + 1 ? addr : addr.slice(0, a) + "…" + addr.slice(-b);
}

// Token amount in raw units -> UI string.
export function tokenAmount(raw, decimals, maxDp = 6) {
  const n = BigInt(raw);
  const d = BigInt(10) ** BigInt(decimals);
  const whole = n / d;
  let frac = (n % d).toString().padStart(decimals, "0").slice(0, maxDp).replace(/0+$/, "");
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return frac ? w + "." + frac : w;
}

// "1.5" -> raw integer string for a token with `decimals`. Returns null when not a number.
export function toRaw(str, decimals) {
  const s = String(str).trim().replace(/,/g, ".");
  if (!/^\d*\.?\d*$/.test(s) || s === "" || s === ".") return null;
  const [w, f = ""] = s.split(".");
  const frac = (f + "0".repeat(decimals)).slice(0, decimals);
  const raw = BigInt((w || "0") + frac);
  return raw.toString();
}

export function date(ts) {
  if (!ts) return "";
  const d = new Date(ts * 1000);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
