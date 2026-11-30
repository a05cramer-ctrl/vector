// One shared RPC client for the page, built from config.js (window.VECTOR_CFG.RPC) or net.js defaults.
import { createRpc } from "./rpc.js";
import { RPC_DEFAULT } from "./net.js";

let client = null;
export function getRpc() {
  if (!client) {
    const cfg = (typeof window !== "undefined" && window.VECTOR_CFG) || {};
    client = createRpc(Array.isArray(cfg.RPC) && cfg.RPC.length ? cfg.RPC : RPC_DEFAULT);
  }
  return client;
}
// Tests and the probe can hand in their own client.
export function setRpc(r) { client = r; }
