// node build.mjs -> dist/index.html + config.js + favicon.svg + apple-touch-icon.png + og.jpg
// SITE_URL=https://example.com/ node build.mjs -> absolute og/twitter image URLs
import { build } from "esbuild";
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE_URL = process.env.SITE_URL || "";
const root = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(root, "dist");
const src = (...p) => path.join(root, "src", ...p);
const read = (p) => readFileSync(p, "utf8");
mkdirSync(out, { recursive: true });
mkdirSync(src("assets"), { recursive: true });
for (const f of ["mark.svg", "favicon.svg", "apple-touch-icon.png", "og.jpg"]) { const from = path.join(root, "..", "art", f); if (existsSync(from)) copyFileSync(from, src("assets", f)); }

const js = async (entry) => (await build({ entryPoints: [entry], bundle: true, minify: true, format: "iife", target: ["es2020"], write: false, legalComments: "none", supported: { "dynamic-import": true } })).outputFiles[0].text;
const b64 = (p) => readFileSync(p).toString("base64");
const nm = (p) => path.join(root, "node_modules", p);
const fonts = `
@font-face{font-family:"Instrument Sans";font-style:normal;font-weight:400 700;font-display:block;src:url(data:font/woff2;base64,${b64(nm("@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2"))}) format("woff2")}
@font-face{font-family:"Geist Mono";font-style:normal;font-weight:400;font-display:block;src:url(data:font/woff2;base64,${b64(nm("@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2"))}) format("woff2")}
@font-face{font-family:"Geist Mono";font-style:normal;font-weight:500;font-display:block;src:url(data:font/woff2;base64,${b64(nm("@fontsource/geist-mono/files/geist-mono-latin-500-normal.woff2"))}) format("woff2")}
`;
const css = (await build({ entryPoints: [src("styles.css")], bundle: true, minify: true, write: false, loader: { ".css": "css" } })).outputFiles[0].text;
const mark = read(src("assets", "mark.svg")).replace("<svg ", '<svg aria-hidden="true" ');
const safe = (s) => s.replace(/<\/script/gi, "<\\/script");
const parts = {
  CSS: fonts + css,
  HEAD_JS: safe(await js(src("head.js"))),
  INTRO_JS: safe(await js(src("intro.js"))),
  JS: safe(await js(src("main.js"))),
  MARK: mark,
  CFG_FALLBACK: "if(!window.VECTOR_CFG){" + read(src("config.js")).replace(/^\/\/.*$/gm, "").trim() + "}",
  SITE_URL,
  OG_URL: SITE_URL ? `<meta property="og:url" content="${SITE_URL}">\n<link rel="canonical" href="${SITE_URL}">` : "",
};
// marks appear several times on the page: give each copy its own clip-path ids
let mk = 0;
const fill = (s) => s.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => {
  if (k === "MARK") { mk++; return mark; }
  return k in parts ? parts[k] : m;
});
const html = fill(read(src("index.html")));
writeFileSync(path.join(out, "index.html"), html);
copyFileSync(src("config.js"), path.join(out, "config.js"));
for (const f of ["favicon.svg", "apple-touch-icon.png", "og.jpg"]) if (existsSync(src("assets", f))) copyFileSync(src("assets", f), path.join(out, f));
console.log(`build -> dist/index.html ${(html.length / 1024).toFixed(0)} kB · files: ${readdirSync(out).join(", ")}`);
