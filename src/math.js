// Coin arithmetic. Pure functions: parse an expression, add up vectors, find the nearest live coin.
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// "$PEPE − frog + dog" -> [{sign:1, kind:'coin', key:'PEPE'}, {sign:-1, kind:'word', text:'frog'}, {sign:1, kind:'word', text:'dog'}]
export function parse(expr) {
  const s = String(expr || "").replace(/[−–—]/g, "-").trim();
  if (!s) return [];
  const terms = [];
  let sign = 1, buf = "";
  const flush = () => {
    const t = buf.trim().replace(/\s+/g, " ");
    buf = "";
    if (!t) return;
    if (t.startsWith("$") && t.length > 1) terms.push({ sign, kind: "coin", key: t.slice(1) });
    else if (B58.test(t)) terms.push({ sign, kind: "coin", key: t });
    else terms.push({ sign, kind: "word", text: t.toLowerCase() });
  };
  for (const ch of s) {
    if (ch === "+" || ch === "-") { flush(); sign = ch === "+" ? 1 : -1; }
    else buf += ch;
  }
  flush();
  return terms;
}

// A coin's ticker without a leading $ (some coins put it in their symbol).
export const sym = (c) => String(c.s).replace(/^\$+/, "");

// Index coin lookup by $SYMBOL (case-insensitive, most liquid wins) or by mint.
export function findCoin(index, key) {
  const k = String(key).toLowerCase();
  let best = null;
  for (const c of index) {
    if (c.m === key) return c;
    if (sym(c).toLowerCase() === k && (!best || (c.liq || 0) > (best.liq || 0))) best = c;
  }
  return best;
}

export function normalize(v) {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}

export function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

// terms with .vec already set. Words count WORD_WEIGHT times when at least one coin is in the sum.
export function combine(terms, wordWeight) {
  const dim = terms[0].vec.length;
  const hasCoin = terms.some((t) => t.kind === "coin");
  const out = new Array(dim).fill(0);
  for (const t of terms) {
    const w = t.sign * (t.kind === "word" && hasCoin ? wordWeight : 1);
    for (let i = 0; i < dim; i++) out[i] += w * t.vec[i];
  }
  return normalize(out);
}

// Term-by-term scoring. Each term scores every coin by cosine similarity; the scores are turned into z-scores
// (how far above the average coin) so a picture term and a word term count the same; then they are added with their signs.
// Measured Nov 30 on 265 live coins: DOGE − dog + cat = MEW, POPCAT − cat + dog = Bonk, WIF − dog + cat = ZCAT, MEW − cat + frog = BOME.
export function zscores(a) {
  let m = 0; for (const x of a) m += x; m /= a.length || 1;
  let v = 0; for (const x of a) v += (x - m) * (x - m);
  const sd = Math.sqrt(v / (a.length || 1)) || 1;
  return a.map((x) => (x - m) / sd);
}
export function rank(index, terms, exclude = [], n = 3) {
  const total = new Array(index.length).fill(0);
  for (const t of terms) {
    const z = zscores(index.map((c) => dot(c.vec, t.vec)));
    for (let i = 0; i < z.length; i++) total[i] += t.sign * z[i];
  }
  const skip = new Set(exclude);
  return index.map((coin, i) => ({ coin, score: total[i] })).filter((r) => !skip.has(r.coin.m)).sort((a, b) => b.score - a.score).slice(0, n);
}

// -> top n [{coin, score}] excluding the coins in the expression
export function nearest(index, v, exclude = [], n = 3) {
  const skip = new Set(exclude);
  return index.filter((c) => !skip.has(c.m)).map((c) => ({ coin: c, score: dot(c.vec, v) })).sort((a, b) => b.score - a.score).slice(0, n);
}

// int8 base64 -> normalized float vector (the index stores round(v / max|v| * 127))
export function decodeVec(b64) {
  const bin = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
  const v = new Array(bin.length);
  for (let i = 0; i < bin.length; i++) { const b = bin.charCodeAt(i); v[i] = (b > 127 ? b - 256 : b) / 127; }
  return normalize(v);
}

export function encodeVec(v) {
  // scaled to the largest component: the page normalizes on decode, so the scale itself is not needed
  let m = 0; for (const x of v) m = Math.max(m, Math.abs(x));
  m = m || 1;
  const bytes = new Uint8Array(v.length);
  for (let i = 0; i < v.length; i++) { const q = Math.max(-127, Math.min(127, Math.round((v[i] / m) * 127))); bytes[i] = q < 0 ? q + 256 : q; }
  return Buffer.from(bytes).toString("base64");
}

// Pretty form for display and sharing: "$PEPE − frog + dog"
export function format(terms, index) {
  return terms.map((t, i) => {
    const op = i === 0 ? (t.sign < 0 ? "− " : "") : t.sign < 0 ? " − " : " + ";
    if (t.kind === "coin") { const c = index && findCoin(index, t.key); return op + "$" + (c ? sym(c) : t.key); }
    return op + t.text;
  }).join("");
}
