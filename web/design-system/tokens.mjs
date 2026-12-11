#!/usr/bin/env node
// Bangkitkan tokens.css dari tokens.json dan cek kontras warna (WCAG 2.1).
//
//   node tokens.mjs          build + check
//   node tokens.mjs build    hanya tulis tokens.css
//   node tokens.mjs check    hanya cek kontras (exit 1 kalau ada yang gagal)
//
// Tanpa dependensi. Butuh Node 18+.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const tokens = JSON.parse(readFileSync(join(here, "tokens.json"), "utf8"));
const primitive = tokens.primitive;
const THEMES = ["light", "dark"];

const isNote = (key) => key.startsWith("_");

function resolve(value) {
  if (typeof value !== "string") return value;
  return value.replace(/\{(\w+)\}/g, (_, name) => {
    if (!(name in primitive)) throw new Error(`Primitif tidak dikenal: {${name}}`);
    return primitive[name];
  });
}

function themeEntries(theme) {
  return Object.entries(tokens.color[theme])
    .filter(([key]) => !isNote(key))
    .map(([key, value]) => [key, resolve(value)]);
}

function assertSameKeys() {
  const [a, b] = THEMES.map((t) => new Set(themeEntries(t).map(([k]) => k)));
  const onlyA = [...a].filter((k) => !b.has(k));
  const onlyB = [...b].filter((k) => !a.has(k));
  if (onlyA.length || onlyB.length) {
    throw new Error(`Token tema tidak seimbang. Hanya light: ${onlyA.join(", ") || "-"}. Hanya dark: ${onlyB.join(", ") || "-"}.`);
  }
}

function build() {
  assertSameKeys();
  const out = [
    "/*",
    " * Jangkau design tokens v" + tokens.meta.version,
    " * DIBANGKITKAN dari tokens.json oleh tokens.mjs. Jangan diedit langsung.",
    " * Tema terang adalah bawaan. Tema gelap: pasang data-theme=\"dark\" di <html> atau di kontainer mana pun.",
    " */",
    "",
    ":root {",
  ];
  for (const [key, value] of Object.entries(tokens.scale)) {
    if (!isNote(key)) out.push(`  --jk-${key}: ${value};`);
  }
  out.push("}", "");

  for (const theme of THEMES) {
    out.push(theme === "light" ? ':root,\n[data-theme="light"] {' : '[data-theme="dark"] {');
    out.push(`  color-scheme: ${theme};`);
    for (const [key, value] of themeEntries(theme)) out.push(`  --jk-${key}: ${value};`);
    out.push("}", "");
  }

  writeFileSync(join(here, "tokens.css"), out.join("\n"));
  const scaleCount = Object.keys(tokens.scale).filter((k) => !isNote(k)).length;
  console.log(`tokens.css ditulis: ${scaleCount} variabel skala, ${themeEntries("light").length} variabel warna per tema.`);
}

function luminance(hex) {
  const n = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi + 0.05) / (lo + 0.05);
}

function check() {
  const hex = /^#[0-9a-f]{6}$/i;
  let failures = 0;
  for (const theme of THEMES) {
    const vars = Object.fromEntries(themeEntries(theme));
    for (const [fg, bg, min] of tokens.checks.pairs) {
      const a = vars[fg];
      const b = vars[bg];
      if (!hex.test(a ?? "") || !hex.test(b ?? "")) {
        throw new Error(`Pasangan ${fg} / ${bg} (${theme}) bukan warna hex: ${a} / ${b}`);
      }
      const ratio = contrast(a, b);
      const ok = ratio >= min;
      if (!ok) failures += 1;
      console.log(`${ok ? "OK   " : "GAGAL"} ${theme.padEnd(5)} ${ratio.toFixed(2).padStart(5)} >= ${min}  ${fg} di atas ${bg}`);
    }
  }
  const total = tokens.checks.pairs.length * THEMES.length;
  if (failures) {
    console.error(`\n${failures} dari ${total} pasangan gagal.`);
    process.exitCode = 1;
  } else {
    console.log(`\nSemua ${total} pasangan lolos.`);
  }
}

const mode = process.argv[2] ?? "all";
if (mode === "build" || mode === "all") build();
if (mode === "check" || mode === "all") check();
if (!["build", "check", "all"].includes(mode)) {
  console.error("Pakai: node tokens.mjs [build|check]");
  process.exitCode = 2;
}
