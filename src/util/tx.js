// A version 0 transaction, compiled and serialized by hand (no @solana/web3.js in the page).
// Same key ordering and lookup-table draining as web3.js MessageV0.compile; the tests compare the bytes.
import { b58decode } from "./base58.js";
import { COMPUTE_BUDGET_PROGRAM, ATA_PROGRAM, SYSTEM_PROGRAM, TOKEN_PROGRAM } from "../net.js";

function compactU16(n) {
  const out = [];
  for (;;) {
    let b = n & 0x7f; n >>= 7;
    if (n) { out.push(b | 0x80); } else { out.push(b); break; }
  }
  return out;
}
const key = (k) => (typeof k === "string" ? b58decode(k) : k);

// instructions: [{ programId, accounts: [{ pubkey, isSigner, isWritable }], data: Uint8Array }]
// lookupTables: { tableAddress: [address, ...] }   blockhash: base58 string or 32 bytes
export function compileV0({ payer, instructions, blockhash, lookupTables = {} }) {
  const meta = new Map(); // address -> { isSigner, isWritable, isInvoked }, insertion order matters
  const get = (a) => { let m = meta.get(a); if (!m) { m = { isSigner: false, isWritable: false, isInvoked: false }; meta.set(a, m); } return m; };
  const p = get(payer); p.isSigner = true; p.isWritable = true;
  for (const ix of instructions) {
    get(ix.programId).isInvoked = true;
    for (const a of ix.accounts) { const m = get(a.pubkey); m.isSigner = m.isSigner || !!a.isSigner; m.isWritable = m.isWritable || !!a.isWritable; }
  }
  // move what the lookup tables hold out of the static list (never signers, never invoked programs)
  const lookups = [], loadedW = [], loadedR = [];
  for (const [table, addresses] of Object.entries(lookupTables)) {
    const drain = (wantWritable) => {
      const idxs = [], keys = [];
      for (const [addr, m] of [...meta.entries()]) {
        if (m.isSigner || m.isInvoked || m.isWritable !== wantWritable) continue;
        const i = addresses.indexOf(addr);
        if (i >= 0 && i < 256) { idxs.push(i); keys.push(addr); meta.delete(addr); }
      }
      return [idxs, keys];
    };
    const [w, wk] = drain(true);
    const [r, rk] = drain(false);
    if (!w.length && !r.length) continue;
    lookups.push({ table, writable: w, readonly: r });
    loadedW.push(...wk); loadedR.push(...rk);
  }
  const entries = [...meta.entries()];
  const ws = entries.filter(([, m]) => m.isSigner && m.isWritable).map(([a]) => a);
  const rs = entries.filter(([, m]) => m.isSigner && !m.isWritable).map(([a]) => a);
  const wn = entries.filter(([, m]) => !m.isSigner && m.isWritable).map(([a]) => a);
  const rn = entries.filter(([, m]) => !m.isSigner && !m.isWritable).map(([a]) => a);
  const staticKeys = [...ws, ...rs, ...wn, ...rn];
  if (staticKeys[0] !== payer) throw new Error("fee payer must be the first account");
  const all = [...staticKeys, ...loadedW, ...loadedR];
  if (all.length > 256) throw new Error("too many accounts");
  const index = new Map(all.map((a, i) => [a, i]));

  const bytes = [0x80, ws.length + rs.length, rs.length, rn.length, ...compactU16(staticKeys.length)];
  for (const a of staticKeys) bytes.push(...key(a));
  bytes.push(...key(blockhash));
  bytes.push(...compactU16(instructions.length));
  for (const ix of instructions) {
    bytes.push(index.get(ix.programId), ...compactU16(ix.accounts.length));
    for (const a of ix.accounts) bytes.push(index.get(a.pubkey));
    bytes.push(...compactU16(ix.data.length), ...ix.data);
  }
  bytes.push(...compactU16(lookups.length));
  for (const l of lookups) {
    bytes.push(...key(l.table), ...compactU16(l.writable.length), ...l.writable, ...compactU16(l.readonly.length), ...l.readonly);
  }
  return { message: Uint8Array.from(bytes), signers: ws.length + rs.length };
}

// Wire format with empty signature slots; the wallet fills them in.
export function unsignedTx({ message, signers }) {
  const head = compactU16(signers);
  const out = new Uint8Array(head.length + 64 * signers + message.length);
  out.set(head, 0); out.set(message, head.length + 64 * signers);
  return out;
}

export function computeUnitLimitIx(units) {
  return { programId: COMPUTE_BUDGET_PROGRAM, accounts: [], data: Uint8Array.of(2, units & 255, (units >> 8) & 255, (units >> 16) & 255, (units >>> 24) & 255) };
}

// createAssociatedTokenAccountIdempotent(payer, ata, owner, mint)
export function createAtaIdempotentIx(payer, ata, owner, mint, tokenProgram = TOKEN_PROGRAM) {
  return {
    programId: ATA_PROGRAM,
    accounts: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM, isSigner: false, isWritable: false },
      { pubkey: tokenProgram, isSigner: false, isWritable: false },
    ],
    data: Uint8Array.of(1),
  };
}

export function bytesToB64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
