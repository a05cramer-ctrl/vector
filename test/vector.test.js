import test from "node:test";
import assert from "node:assert";
import { parse, findCoin, rank, zscores, encodeVec, decodeVec, normalize, format } from "../src/math.js";

test("parse coins, words, both minus signs", () => {
  const t = parse("$PEPE − frog + dog");
  assert.deepEqual(t.map((x) => [x.sign, x.kind, x.key || x.text]), [[1, "coin", "PEPE"], [-1, "word", "frog"], [1, "word", "dog"]]);
  assert.deepEqual(parse("$WIF - a hat +sunglasses").map((x) => x.text || x.key), ["WIF", "a hat", "sunglasses"]);
  assert.equal(parse("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263")[0].kind, "coin");
  assert.equal(parse("").length, 0);
});

test("findCoin: symbol is case-insensitive, most liquid wins, mint matches", () => {
  const idx = [{ m: "a", s: "PEPE", liq: 10 }, { m: "b", s: "pepe", liq: 99 }, { m: "c", s: "DOGE", liq: 1 }, { m: "d", s: "$WIF", liq: 5 }];
  assert.equal(findCoin(idx, "WIF").m, "d");
  assert.equal(findCoin(idx, "Pepe").m, "b");
  assert.equal(findCoin(idx, "c").s, "DOGE");
  assert.equal(findCoin(idx, "NOPE"), null);
});

test("arithmetic lands on the right coin and never returns an input", () => {
  // axes: 0 frog, 1 dog, 2 cat, 3 hat
  const coin = (m, v) => ({ m, s: m, vec: normalize(v) });
  const idx = [coin("PEPE", [1, 0, 0, 0.2]), coin("WIF", [0, 1, 0, 0.9]), coin("DOGE", [0, 1, 0, 0]), coin("MEW", [0, 0, 1, 0])];
  const word = (sign, text, v) => ({ sign, kind: "word", text, vec: normalize(v) });
  const terms = [{ sign: 1, kind: "coin", key: "PEPE", vec: idx[0].vec }, word(-1, "frog", [1, 0, 0, 0]), word(1, "dog", [0, 1, 0, 0])];
  const top = rank(idx, terms, ["PEPE"]);
  assert.ok(["WIF", "DOGE"].includes(top[0].coin.m));
  assert.ok(top.every((r) => r.coin.m !== "PEPE"));
  const withHat = rank(idx, [...terms, word(1, "hat", [0, 0, 0, 1])], ["PEPE"]);
  assert.equal(withHat[0].coin.m, "WIF");
  const z = zscores([1, 2, 3]);
  assert.ok(Math.abs(z[0] + z[2]) < 1e-9 && z[1] === 0);
});

test("int8 vectors round-trip", () => {
  const v = normalize(Array.from({ length: 512 }, (_, i) => Math.sin(i)));
  const back = decodeVec(encodeVec(v));
  let d = 0; for (let i = 0; i < v.length; i++) d += v[i] * back[i];
  assert.ok(d > 0.999);
});

test("format", () => {
  assert.equal(format(parse("$pepe - frog + dog"), [{ m: "x", s: "PEPE" }]), "$PEPE − frog + dog");
});
